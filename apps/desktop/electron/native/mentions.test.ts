import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readMentions, replaceMentions } from "../../shared/mentions";
import { indexVault } from "./index/indexer";
import { linkMentions, unlinkedMentions } from "./mentions";

let parent: string;
let root: string;
let db: string;
beforeEach(() => {
  parent = fs.mkdtempSync(path.join(os.tmpdir(), "copper-mentions-"));
  root = path.join(parent, "Vault");
  db = path.join(parent, "index.db");
  fs.mkdirSync(root);
});
afterEach(() => fs.rmSync(parent, { recursive: true, force: true }));
function write(relative: string, text: string) {
  fs.mkdirSync(path.join(root, path.dirname(relative)), { recursive: true });
  fs.writeFileSync(path.join(root, relative), text);
}
const read = (relative: string) =>
  fs.readFileSync(path.join(root, relative), "utf8");
const link = (source: string, name = "Plan") =>
  replaceMentions(source, [name], (written) => `<${written}>`);

describe("mentions in text", () => {
  it("skips links, code, addresses, tags, headings and properties", () => {
    const kept = [
      "---\ntitle: Plan\n---",
      "# Plan",
      "## Use `x` in Plan",
      "[[Plan]] ![[Plan]] [Plan](x.md) [the Plan][ref]",
      "`Plan` https://example.com/Plan #Plan Plans re-Plan",
      "[ref]: Plan.md",
      "```\nPlan\n```",
      "[due:: Plan]",
    ].join("\n\n");
    expect(link(kept)).toBe(kept);
    expect(link(`${kept}\n\nThe plan, "Plan".`)).toBe(
      `${kept}\n\nThe <plan>, "<Plan>".`,
    );
  });

  it("treats a name as words, not a pattern", () => {
    expect(link("Is C++ (new) here?", "C++ (new)")).toBe(
      "Is <C++ (new)> here?",
    );
    expect(link("Größe und größer", "größe")).toBe("<Größe> und größer");
    expect(link("ab ab", "ab")).toBe("ab ab");
  });

  it("shows the words around the first mention", () => {
    expect(readMentions("- [ ] Read the plan again, plan", ["Plan"])).toEqual({
      before: "Read the ",
      match: "plan",
      after: " again, plan",
    });
    expect(readMentions("`Plan` and [[Plan]], then Plan.", ["Plan"])).toEqual({
      before: "`Plan` and [[Plan]], then ",
      match: "Plan",
      after: ".",
    });
  });
});

describe("mentions in a Vault", () => {
  it("lists notes that name this one and don't link to it", () => {
    write("Garden plan.md", "# Garden plan\n");
    write("a.md", "See the garden plan today.\n");
    write("b.md", "See [[Garden plan]] and the garden plan.\n");
    write("c.md", "A garden without a plan.\n");
    write("Archive/d.md", "garden plan\n");
    write("Secret/e.md", "garden plan\n");
    write(
      ".copper/journal/entries/2026/12/20261220-090000-aaaa.md",
      "---\ntype: journal\n---\ngarden plan\n",
    );
    indexVault(db, root);
    expect(
      unlinkedMentions(root, db, "Garden plan.md", ["Secret"]).map(
        (mention) => mention.path,
      ),
    ).toEqual(["a.md"]);
  });

  it("links mentions and keeps the words as written", () => {
    write("Garden plan.md", "");
    write(
      "a.md",
      "Garden plan, the garden plan.\n\n| garden plan |\n| - |\n| [[A]] garden plan [[B]] |\n| `a` garden plan `b` |\n",
    );
    indexVault(db, root);
    expect(
      linkMentions(root, db, "Garden plan.md", ["a.md", "missing.md"]),
    ).toEqual({ linked: ["a.md"], failed: 1, locked: [] });
    expect(read("a.md")).toBe(
      "[[Garden plan]], the [[Garden plan|garden plan]].\n\n| [[Garden plan\\|garden plan]] |\n| - |\n| [[A]] [[Garden plan\\|garden plan]] [[B]] |\n| `a` [[Garden plan\\|garden plan]] `b` |\n",
    );
    indexVault(db, root);
    expect(unlinkedMentions(root, db, "Garden plan.md")).toEqual([]);
  });

  it("does not look for notes without a name", () => {
    write("Untitled 2.md", "");
    write("a.md", "This is untitled 2.\n");
    indexVault(db, root);
    expect(unlinkedMentions(root, db, "Untitled 2.md")).toEqual([]);
  });
});
