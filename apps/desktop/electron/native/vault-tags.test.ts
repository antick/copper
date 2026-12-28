import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { indexSavedFiles, indexVault } from "./index/indexer";
import { undoEdits } from "./undo-edits";
import { listTags, renameTag, renameTagIn } from "./vault-tags";

let dir = "";
let db = "";
const at = (name: string) => path.join(dir, name);
beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "copper-tags-")));
  db = at("index.db");
  fs.writeFileSync(
    at("a.md"),
    "---\ntags: [work, other]\n---\n#Work and #work/clients\n",
  );
  fs.writeFileSync(at("b.md"), "#work here, `#work` there #workshop\r\n");
  fs.mkdirSync(at("Hidden"));
  fs.writeFileSync(at("Hidden/c.md"), "#work\n");
  indexVault(db, dir);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

it("counts notes once for each tag", () => {
  expect(listTags(db, ["Hidden"])).toEqual([
    { tag: "other", count: 1 },
    { tag: "work", count: 2 },
    { tag: "work/clients", count: 1 },
    { tag: "workshop", count: 1 },
  ]);
});

it("renames a tag with the ones below it, and undoes it", () => {
  const before = ["a.md", "b.md"].map((name) => fs.readFileSync(at(name)));
  const result = renameTag(dir, db, "work", "job", ["Hidden"]);
  expect(result).toMatchObject({ changed: ["a.md", "b.md"], failed: [] });
  expect(fs.readFileSync(at("a.md"), "utf8")).toBe(
    "---\ntags: [job, other]\n---\n#job and #job/clients\n",
  );
  expect(fs.readFileSync(at("b.md"), "utf8")).toBe(
    "#job here, `#work` there #workshop\r\n",
  );
  expect(fs.readFileSync(at("Hidden/c.md"), "utf8")).toBe("#work\n");
  indexSavedFiles(db, dir, result.changed);
  expect(listTags(db, ["Hidden"]).map(({ tag }) => tag)).not.toContain("work");
  // A note that changed since keeps that change.
  fs.appendFileSync(at("b.md"), "more");
  expect(undoEdits(dir, result.undo ?? "")).toEqual({
    changed: ["a.md"],
    failed: ["b.md"],
    locked: [],
  });
  expect(fs.readFileSync(at("a.md")).equals(before[0])).toBe(true);
});

describe("tags property", () => {
  it.each([
    ["tags: work, home", "tags: job, home"],
    ["tags: work", "tags: job"],
    [
      "tags:\n  - work # mine\n  - home\nstatus: work",
      "tags:\n  - job # mine\n  - home\nstatus: work",
    ],
    ["tags: [\"work/a\", '#work']", "tags: [\"job/a\", '#job']"],
    ["title: work\ntags: [work]", "title: work\ntags: [job]"],
  ])("%s", (before, after) => {
    expect(renameTagIn(`---\n${before}\n---\nText`, "work", "job")).toBe(
      `---\n${after}\n---\nText`,
    );
  });
});

it("refuses a name that is no tag", () => {
  for (const name of ["", "two words", "12", "a//b", "a/"])
    expect(() => renameTag(dir, db, "work", name)).toThrow("A tag has");
});
