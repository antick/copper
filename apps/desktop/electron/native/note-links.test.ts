import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { backlinksFor } from "./backlinks";
import { indexVault } from "./index/indexer";
import { suggestLinks } from "./link-suggestions";
import { noteRecords } from "./note-records";
import { previewRename, renameWithLinks, undoRename } from "./rename";
import { notesInFolder, searchNotes } from "./search";

let root: string;
let db: string;

beforeEach(() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-links-"));
  root = path.join(dir, "vault");
  db = path.join(dir, "index.db");
  fs.mkdirSync(root);
});
afterEach(() => {
  fs.rmSync(path.dirname(root), { recursive: true, force: true });
});

function write(files: Record<string, string>) {
  for (const [name, contents] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
  }
  indexVault(db, root);
}
const read = (name: string) => fs.readFileSync(path.join(root, name), "utf8");
function rename(from: string, to: string) {
  const { review } = previewRename(root, db, from, to);
  const result = renameWithLinks(root, db, from, to, review);
  indexVault(db, root);
  return result;
}

describe("links after a rename", () => {
  it("keeps code spans inside their Markdown blocks during indexing and rename", () => {
    const source = [
      "One literal `",
      "",
      "See [[Plan#Budget]].",
      "",
      "Another literal `",
      "",
      "- Lone `",
      "- [[Plan#List]]",
      "- Lone `",
      "",
      "Example `code",
      "[[Plan#Example]]`",
    ].join("\r\n");
    write({ "Plan.md": "# Plan", "Guide.md": source });
    expect(
      backlinksFor(db, "Plan.md")
        .map((link) => link.line)
        .sort(),
    ).toEqual([3, 8]);
    expect(rename("Plan.md", "Roadmap.md").updated).toEqual(["Guide.md"]);
    expect(read("Guide.md")).toBe(
      source
        .replace("Plan#Budget", "Roadmap#Budget")
        .replace("Plan#List", "Roadmap#List"),
    );
  });

  it("updates wiki and Markdown links and keeps headings and link text", () => {
    write({
      "Trips/Food.md": "# Food\n",
      "Trips/Plan.md":
        "[[Food]] [[food#Bakeries|bread]] [[Trips/Food.md]] ![[Food]]\n[x](Food.md#a) ![](<Food.md>)\n",
      "Index.md": "[food](Trips/Food.md) [web](https://a.b/Food.md)\n",
    });
    const result = rename("Trips/Food.md", "Trips/Good places.md");
    expect(result.failed).toBe(0);
    expect(result.updated.sort()).toEqual(["Index.md", "Trips/Plan.md"]);
    expect(read("Trips/Plan.md")).toBe(
      "[[Good places]] [[Good places#Bakeries|bread]] [[Trips/Good places.md]] ![[Good places]]\n[x](Good%20places.md#a) ![](Good%20places.md)\n",
    );
    expect(read("Index.md")).toBe(
      "[food](Trips/Good%20places.md) [web](https://a.b/Food.md)\n",
    );
  });

  it("updates links that name their address on a line of its own", () => {
    write({
      "Food.md": "a\n",
      "Plan.md":
        'See [it][f] and [that].\n\n[f]: Food.md#a "Eat"\n[that]: <Food.md>\n[^1]: Food.md\n[web]: https://a.b/Food.md\n```\n[f]: Food.md\n```\n',
    });
    expect(rename("Food.md", "Good food.md").updated).toEqual(["Plan.md"]);
    expect(read("Plan.md")).toBe(
      'See [it][f] and [that].\n\n[f]: Good%20food.md#a "Eat"\n[that]: Good%20food.md\n[^1]: Food.md\n[web]: https://a.b/Food.md\n```\n[f]: Food.md\n```\n',
    );
  });

  it("leaves code and unrelated links alone", () => {
    const text = "`[[Food]]`\n\n```\n[[Food]] [a](Food.md)\n```\n[[Other]]\n";
    write({ "Food.md": "a\n", "Other.md": "b\n", "Plan.md": text });
    expect(rename("Food.md", "Eat.md").updated).toEqual([]);
    expect(read("Plan.md")).toBe(text);
  });

  it("keeps links by title and restores the same text when undone", () => {
    const text = "[[My title]] and [[food]]\n";
    write({ "food.md": "# My title\n", "Plan.md": text });
    rename("food.md", "eat.md");
    expect(read("Plan.md")).toBe("[[My title]] and [[eat]]\n");
    rename("eat.md", "food.md");
    expect(read("Plan.md")).toBe(text);
  });

  it("follows a moved folder and the moved notes' own links", () => {
    write({
      "A/One.md": "[two](Two.md) [top](../Top.md) ![p](../img/a.png)\n",
      "A/Two.md": "[[A/One]] [[One]]\n",
      "Top.md": "[one](A/One.md) [[A/One|first]]\n",
      "img/a.png": "x",
    });
    rename("A", "B/C");
    expect(read("B/C/One.md")).toBe(
      "[two](Two.md) [top](../../Top.md) ![p](../../img/a.png)\n",
    );
    expect(read("B/C/Two.md")).toBe("[[B/C/One]] [[One]]\n");
    expect(read("Top.md")).toBe("[one](B/C/One.md) [[B/C/One|first]]\n");
  });

  it("uses the path when another note has the new name", () => {
    write({
      "A/One.md": "a\n",
      "B/Two.md": "b\n",
      "Plan.md": "[[One]] [[Two]]\n",
    });
    rename("A/One.md", "A/Two.md");
    // The older link must not start leading to the renamed note.
    expect(read("Plan.md")).toBe("[[A/Two]] [[B/Two]]\n");
  });

  it("uses a Markdown link for a name that ends a wiki link", () => {
    write({ "One.md": "a\n", "Plan.md": "[[One]] [[One|first]]\n" });
    rename("One.md", "One [new].md");
    expect(read("Plan.md")).toBe(
      "[One](One%20%5Bnew%5D.md) [first](One%20%5Bnew%5D.md)\n",
    );
  });

  it("updates links in Journal entries and in properties", () => {
    const entry = ".copper/journal/entries/2026/12/20261225-101500-abcd.md";
    write({
      "One.md": "a\n",
      "Plan.md": '---\nrelated: "[[One]]"\n---\nx\n',
      [entry]: "---\ntype: journal\n---\nSee [[One]]\n",
    });
    rename("One.md", "Two.md");
    expect(read("Plan.md")).toContain('related: "[[Two]]"');
    expect(read(entry)).toContain("[[Two]]");
  });
});

describe("link suggestions", () => {
  beforeEach(() =>
    write({
      "Trips/Lisbon food.md": "# Lisbon food\n\n## Bakeries\n\n## Seafood\n",
      "Trips/Packing.md":
        "---\naliases: [Luggage list]\n---\n#travel\n```\n# not a heading\n```\n## What to bring\n",
      "A/Same.md": "a\n",
      "B/Same.md": "b\n",
      "Me.md": "## My part\n",
    }),
  );
  const links = (query: string, hidden: string[] = []) =>
    suggestLinks(db, query, "Me.md", hidden).map(({ link }) => link);

  it("finds notes by name and by other names", () => {
    expect(links("lisb")).toEqual(["Lisbon food"]);
    expect(suggestLinks(db, "lugg", "Me.md")).toEqual([
      {
        path: "Trips/Packing.md",
        title: "Packing",
        alias: "Luggage list",
        link: "Packing",
      },
    ]);
  });
  it("gives notes that share a name their path", () => {
    expect(links("same").sort()).toEqual(["A/Same", "B/Same"]);
  });
  it("leaves out the columns of a task board", () => {
    write({
      "Board.md":
        "## Tasks\n\n<!-- task-board -->\n## To do\n- [ ] a\n<!-- /task-board -->\n\n## After\n",
    });
    expect(links("Board#")).toEqual(["Board#Tasks", "Board#After"]);
  });

  it("finds headings, also of one note and of this note", () => {
    expect(links("baker")).toEqual(["Lisbon food#Bakeries"]);
    expect(links("Lisbon food#sea")).toEqual(["Lisbon food#Seafood"]);
    expect(links("#")).toEqual(["#My part"]);
    expect(links("Packing#")).toEqual(["Packing#What to bring"]);
  });
  it("leaves out hidden folders everywhere", () => {
    expect(links("lisb", ["Trips"])).toEqual([]);
    expect(searchNotes(db, "Bakeries", { hidden: ["Trips"] })).toEqual([]);
    expect(
      notesInFolder(db, "all", ["Trips", "A"])
        .map(({ path }) => path)
        .sort(),
    ).toEqual(["B/Same.md", "Me.md"]);
    expect(noteRecords(db, "", { hidden: ["Trips"] }).length).toBe(3);
  });
});

it("lists notes with plain properties", () => {
  write({
    "One.md":
      "---\nstatus: active\ncount: 3\ntags: [a]\ndeep: {x: 1}\ndate: 2027-04-12\n---\nText\n",
    "Two.md": "Other\n",
  });
  const one = noteRecords(db).find(({ path }) => path === "One.md");
  expect(one).toMatchObject({
    title: "One",
    tags: ["a"],
    properties: {
      status: "active",
      count: 3,
      tags: ["a"],
      date: "2027-04-12",
    },
  });
  expect(one?.properties).not.toHaveProperty("deep");
  expect(noteRecords(db, "Other").map(({ path }) => path)).toEqual(["Two.md"]);
});

it.each([
  ["escaped backtick", "Literal \\` [[Plan#Real]] and `[[Plan#Example]]`"],
  [
    "indented code",
    "    [[Plan#Example]] [plan](Plan.md)\r\n\r\n[[Plan#Real]]",
  ],
  ["tab indentation", "\t[[Plan#Example]]\n\n[[Plan#Real]]"],
])("preserves examples around %s during indexing and rename", (_, source) => {
  write({ "Guide.md": source, "Plan.md": "## Real" });
  expect(backlinksFor(db, "Plan.md").map((link) => link.targetHeading)).toEqual(
    ["Real"],
  );
  expect(rename("Plan.md", "Roadmap.md").updated).toEqual(["Guide.md"]);
  expect(read("Guide.md")).toBe(source.replace("Plan#Real", "Roadmap#Real"));
});

it("protects table code per cell and preserves escaped pipes in reviewed renames", () => {
  const row =
    "| `[[Plan#Fake\\|sample]]` and `[literal](Plan.md)` | [[Plan#Real\\|label]] | [go](Plan.md) |";
  const source = [
    "| `[[Plan#Header]]` | Link | More |",
    "| --- | --- | --- |",
    row,
    "| lone ` | [[Plan#Other]] | lone ` |",
  ].join("\r\n");
  write({ "Plan.md": "## Real\n## Other", "Guide.md": source });
  const links = backlinksFor(db, "Plan.md").sort(
    (a, b) => (a.line ?? 0) - (b.line ?? 0),
  );
  expect(links).toMatchObject([
    { line: 3, targetHeading: "Real", excerpt: row },
    { line: 4, targetHeading: "Other" },
  ]);
  expect(rename("Plan.md", "Roadmap.md").updated).toEqual(["Guide.md"]);
  expect(read("Guide.md")).toBe(
    source
      .replace("Plan#Real", "Roadmap#Real")
      .replace("Plan#Other", "Roadmap#Other")
      .replace("[go](Plan.md)", "[go](Roadmap.md)"),
  );
});

it.each(["Plan", "Work/Plan"])(
  "keeps references and reviewed renames on the exact path %s",
  (target) => {
    const exact = `${target}.md`;
    const nested = `A/${exact}`;
    const source = `[[${target}#Budget|costs]]`;
    write({ [exact]: "## Budget", [nested]: "## Budget", "Source.md": source });
    expect(backlinksFor(db, exact)).toMatchObject([
      { sourcePath: "Source.md", targetHeading: "Budget" },
    ]);
    expect(backlinksFor(db, nested)).toEqual([]);
    expect(previewRename(root, db, nested, "Other.md").updated).toEqual([]);
    const next = exact.replace("Plan", "Roadmap");
    expect(previewRename(root, db, exact, next).updated).toEqual(["Source.md"]);
    expect(rename(exact, next).updated).toEqual(["Source.md"]);
    expect(read("Source.md")).toBe(source.replace("Plan", "Roadmap"));
    expect(backlinksFor(db, next)).toMatchObject([{ targetHeading: "Budget" }]);
    expect(backlinksFor(db, nested)).toEqual([]);
  },
);

it.for(["Work/Plan.md", "Work/plan.md"])(
  "renames and undoes only the references to %s",
  (from, { skip }) => {
    const upper = "Work/Plan.md";
    const lower = "Work/plan.md";
    const other = from === upper ? lower : upper;
    fs.mkdirSync(path.join(root, "Work"));
    fs.writeFileSync(path.join(root, upper), "## Budget\nUpper");
    if (fs.existsSync(path.join(root, lower)))
      skip("Requires a case-sensitive filesystem");
    const citation = (path: string) => `[[${path}#Budget|costs]]`;
    const original = [citation(upper), citation(lower)].join("\n");
    write({ [lower]: "## Budget\nLower", "Guide.md": original });
    const references = (path: string) =>
      backlinksFor(db, path).map((link) => link.citation);
    expect(references(from)).toEqual([citation(from)]);
    expect(references(other)).toEqual([citation(other)]);
    const to = "Work/Roadmap.md";
    const preview = previewRename(root, db, from, to);
    expect(preview.updated).toEqual(["Guide.md"]);
    const result = renameWithLinks(root, db, from, to, preview.review);
    expect(result.failed).toBe(0);
    expect(read("Guide.md")).toBe(original.replace(from, to));
    expect(references(to)).toEqual([citation(to)]);
    expect(references(other)).toEqual([citation(other)]);
    if (!result.undo) throw Error("Missing Undo token");
    expect(undoRename(root, db, to, from, result.undo).failed).toBe(0);
    expect(read("Guide.md")).toBe(original);
    expect(references(from)).toEqual([citation(from)]);
    expect(references(other)).toEqual([citation(other)]);
  },
);

it("follows a note with a name like that of another file", () => {
  write({
    "Node.js.md": "# Node.js",
    "Guide.md": "[[Node.js#Use]] ![[Node.js]] [[data.json]]",
    "data.json": "{}",
    "data.json.md": "About the data",
  });
  expect(rename("Node.js.md", "Vue.js.md").updated).toEqual(["Guide.md"]);
  expect(read("Guide.md")).toBe("[[Vue.js#Use]] ![[Vue.js]] [[data.json]]");
  // A file with exactly this name comes first.
  expect(rename("data.json.md", "About.md").updated).toEqual([]);
  expect(rename("data.json", "facts.json").updated).toEqual(["Guide.md"]);
  expect(read("Guide.md")).toContain("[[facts.json]]");
});
