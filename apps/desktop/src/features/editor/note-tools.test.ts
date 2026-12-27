import { describe, expect, it } from "vitest";
import { noteLinks } from "@/features/editor/note-links";
import {
  partAsNote,
  relinked,
  relocated,
  splitParts,
  withoutProperties,
  withPart,
  withTopLevel,
} from "@/features/editor/section-moves";
import {
  formulaAt,
  formulaChange,
  formulaSource,
} from "@/features/formulas/formula-editor";
import { fillTemplate, templateQuestions } from "@/features/templates/template";
import { checkNote, fixNote } from "../../../shared/check-note";

const note = (path: string) => ({
  path,
  title: path.replace(/^.*\/|\.md$/g, ""),
});
const messages = (text: string) =>
  checkNote(text).map(({ message, target }) => [message, target?.name]);

describe("note check", () => {
  it("finds nothing wrong with ordinary text", () => {
    expect(
      checkNote(
        "---\ntitle: a [b]()\n---\n\n# A\n\n## B\n\n- [ ] do\n- [x] done\n- a [link](https://a.b) and [^1]\n\n[^1]: text\n\n```js\n- []\n[[x]]\n```\n\n$$\n** a **\n$$\n\n`[]()` **x** and **y**, ~~x~~ or ~~y~~, ==x== or ==y== a ** b ** c? 2 * 3 * 4\n\n| a | b |\n| - | - |\n| 1 |\n".replace(
          "a ** b ** c? ",
          "",
        ),
      ),
    ).toEqual([]);
  });
  it("finds mistakes and corrects the clear ones", () => {
    const text =
      "# A\n\n### B\n\n-[ ] one\n- [x]two\n- []\n\n(site)[https://a.b]\n\n** bold ** and ==  mark ==\n\n[](https://c.d)\n";
    const problems = checkNote(text);
    expect(problems).toHaveLength(8);
    expect(fixNote(text, problems)).toBe(
      "# A\n\n## B\n\n- [ ] one\n- [x] two\n- [ ] \n\n[site](https://a.b)\n\n**bold** and ==mark==\n\n[https://c.d](https://c.d)\n",
    );
  });
  it("sees code in links and headings, and keeps it in a correction", () => {
    expect(
      messages(
        "# `copy()`\n\n## `a` options\n\n## `b` options\n\n[`copy()`](https://a.b/c)",
      ),
    ).toEqual([]);
    expect(messages("## `a` x\n\n## `a` x")).toHaveLength(1);
    expect(messages("## ##")).toEqual([
      ["This heading has no text.", undefined],
    ]);
    expect(messages("- `string`[] is a list\n- `rows`[x].name")).toEqual([]);
    const task = "-[ ]`run` it\n- [x]`stop`\n- [] `wait`";
    expect(fixNote(task, checkNote(task))).toBe(
      "- [ ] `run` it\n- [x] `stop`\n- [ ] `wait`",
    );
    const text = "(the `x` page)[https://a.b] and [ ](https://c.d)";
    expect(fixNote(text, checkNote(text))).toBe(
      "[the `x` page](https://a.b) and [https://c.d](https://c.d)",
    );
  });
  it("says what has no end, no text or no address", () => {
    expect(messages("a[^2]\n\n[^3]: x\n\n[y]()\n\n## \n")).toEqual([
      ["Footnote 2 has no text.", undefined],
      ["Nothing in the text leads to footnote 3.", undefined],
      ["This link has no address.", undefined],
      ["This heading has no text.", undefined],
    ]);
    expect(messages("```\ncode")[0][0]).toMatch(/code block has no end/);
    expect(messages("| a | b |\n| - |\n")[0][0]).toMatch(/2 titles and 1 col/);
  });
  it("names link targets for a look in the Vault", () => {
    expect(
      checkNote(
        "[[N#H|x]] ![[p.png]] [a](b%20c.md#d) [w](https://x.y) [[#Here]]",
      ).map(({ target }) => target),
    ).toEqual([
      { kind: "wiki", name: "N", heading: "H" },
      { kind: "wiki", name: "p.png", heading: "" },
      { kind: "path", name: "b c.md", heading: "d" },
      { kind: "wiki", name: "", heading: "Here" },
    ]);
  });
});

describe("moving parts of notes", () => {
  it("makes a note from a section, with its links and levels", () => {
    const part = {
      from: 0,
      to: 0,
      title: "Trip",
      text: "### Trip\n\n#### Day\n\n[map](../img/m.png) [[Home]]",
    };
    expect(partAsNote(part, "a/b/n.md", "Trip.md")).toBe(
      "## Day\n\n[map](a/img/m.png) [[Home]]\n",
    );
  });
  it("splits at the widest heading that repeats", () => {
    expect(
      splitParts("---\nx: 1\n---\n# T\n\nintro\n\n## A\na\n### A1\n## B\nb"),
    ).toEqual({
      intro: "---\nx: 1\n---\n# T\n\nintro\n",
      parts: [
        { title: "A", text: "## A\na\n### A1" },
        { title: "B", text: "## B\nb" },
      ],
    });
    expect(splitParts("# One\n\ntext")).toBeNull();
    expect(splitParts("```\n# a\n# b\n```")).toBeNull();
  });
  it("moves headings, joins text and points links at the new place", () => {
    expect(withTopLevel("## a\n\n```\n# code\n```\n### b", 1)).toBe(
      "# a\n\n```\n# code\n```\n## b",
    );
    expect(withPart("one\n\n\n", "\ntwo\n")).toBe("one\n\ntwo\n");
    expect(withPart("", "two")).toBe("two\n");
    expect(withoutProperties("---\na: 1\n---\n\nx")).toBe("x");
    const all = noteLinks(
      [
        "Old.md",
        "New.md",
        "Other.md",
        "Work/Old plan.md",
        "Done/New one.md",
      ].map(note),
    );
    expect(
      relinked(
        "[[Old|x]] [[Old#H]] [[Other]] `[[Old]]`",
        "a.md",
        "Old.md",
        "New.md",
        all,
      ),
    ).toBe("[[New|x]] [[New#H]] [[Other]] `[[Old]]`");
    expect(
      relinked(
        "[see](../Work/Old%20plan.md#Goals) [a](Old%20plan.md) ![](<../Work/Old plan.md>) [[Work/Old plan]]",
        "Daily/today.md",
        "Work/Old plan.md",
        "Done/New one.md",
        all,
      ),
    ).toBe(
      "[see](../Done/New%20one.md#Goals) [a](Old%20plan.md) ![](../Done/New%20one.md) [[New one]]",
    );
    expect(relocated("[a](x.md)", "a/n.md", "a/m.md")).toBe("[a](x.md)");
  });
});

describe("template questions", () => {
  const template =
    "---\nstatus: {{ask:Status|draft,done}}\n---\n# {{title}}\n{{if Status = done}}\nFinished on {{date}}\n{{else}}\nStill {{ask:status}}\n{{end}}\n{{if Guest}}With {{ask:Guest=Mina}}{{end}}!";
  it("asks each question once", () => {
    expect(templateQuestions(template)).toEqual([
      { name: "Status", first: "", choices: ["draft", "done"] },
      { name: "Guest", first: "Mina", choices: [] },
    ]);
    expect(templateQuestions("{{title}} {{date:YYYY}}")).toEqual([]);
  });
  it("fills in answers and keeps the parts that hold", () => {
    const now = new Date(2026, 11, 26);
    expect(
      fillTemplate(template, {
        title: "T",
        now,
        answers: { Status: "done", Guest: "" },
      }),
    ).toBe("---\nstatus: done\n---\n# T\nFinished on 2026-12-26\n!");
    expect(
      fillTemplate(template, {
        title: "T",
        now,
        answers: { Status: "draft", Guest: "Sam" },
      }),
    ).toBe("---\nstatus: draft\n---\n# T\nStill draft\nWith Sam!");
  });
  it("nests conditions and compares with not", () => {
    const fill = (a: string, b: string) =>
      fillTemplate("{{if a}}A{{if b != x}}B{{else}}C{{end}}{{else}}D{{end}}", {
        title: "",
        answers: { a, b },
      });
    expect([fill("1", "y"), fill("1", "X"), fill("", "y")]).toEqual([
      "AB",
      "AC",
      "D",
    ]);
  });
});

it("finds the formula at the cursor", () => {
  const doc = "a $x^2$ costs $5 and $6\n\n$$\ny\n$$\n\n";
  expect(formulaAt(doc, 4)).toMatchObject({ latex: "x^2", block: false });
  expect(formulaAt(doc, 30)).toMatchObject({ latex: "y", block: true });
  expect(formulaAt(doc, doc.length)).toMatchObject({ latex: "", block: true });
  expect(formulaAt(doc, 16)).toMatchObject({ latex: "", from: 16, to: 16 });
  expect(formulaSource(" y ", true)).toBe("$$\ny\n$$");
  expect(formulaSource("y", false)).toBe("$y$");
});

it("puts empty lines around a formula on its own line", () => {
  /** `<>` holds the formula or the place for one. */
  const put = (text: string, block = true, latex = "x") => {
    const from = text.indexOf("<");
    const old = /<(.*?)>/s.exec(text)?.[1] ?? "";
    const doc = text.replace(`<${old}>`, () => old);
    const { cursor, ...change } = formulaChange(
      doc,
      { from, to: from + old.length },
      latex,
      block,
    );
    const next =
      doc.slice(0, change.from) + change.insert + doc.slice(change.to);
    expect(next.slice(0, cursor)).toMatch(/\$$/);
    return next;
  };
  expect(put("The area <$x$> is big.\nMore")).toBe(
    "The area\n\n$$\nx\n$$\n\nis big.\nMore",
  );
  expect(put("<$x$> is big.")).toBe("$$\nx\n$$\n\nis big.");
  expect(put("It is <>")).toBe("It is\n\n$$\nx\n$$");
  expect(put("a\n\n<$$\ny\n$$>\n\nb")).toBe("a\n\n$$\nx\n$$\n\nb");
  expect(put("\n<>\n")).toBe("\n$$\nx\n$$\n");
  expect(put("- a <$x$> b")).toBe("- a\n\n  $$\n  x\n  $$\n\n  b");
  expect(put("> a <$x$> b")).toBe("> a\n>\n> $$\n> x\n> $$\n>\n> b");
  expect(put("1. <$x$>", true, "x\n  y")).toBe("1. $$\n   x\n   y\n   $$");
  expect(put("a <$$x$$> b", false, "x\n y")).toBe("a $x y$ b");
});

it("tells notes with the same name apart", () => {
  const paths = [
    "Plan.md",
    "Old/Plan.md",
    "Home/Index.md",
    "Work/Index.md",
    "Work/a#b.md",
  ];
  const links = noteLinks(paths.map(note));
  const text = "[[Plan]] [[Old/Plan]] [[Old/Plan#Goals|goals]]";
  const next = relinked(text, "n.md", "Old/Plan.md", "Work/Index.md", links);
  expect(next).toBe("[[Plan]] [[Work/Index]] [[Work/Index#Goals|goals]]");
  expect(links.find("Work/Index")).toBe("Work/Index.md");
  expect(links.write("n.md", "Work/Index.md")).toBe("[[Work/Index|Index]]");
  // This name would end the link too early.
  expect(links.write("Home/n.md", "Work/a#b.md")).toBe(
    "[a#b](../Work/a%23b.md)",
  );
  expect(
    relinked("[[Old/Plan]]", "n.md", "Old/Plan.md", "Work/a#b.md", links),
  ).toBe("[Old/Plan](Work/a%23b.md)");
});
