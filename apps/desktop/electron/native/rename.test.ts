import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { isIndexReady, openIndex } from "./index/db";
import { indexVault } from "./index/indexer";
import { renameWithLinks } from "./rename";

let dir: string;
let root: string;
let db: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-rename-"));
  root = path.join(dir, "vault");
  db = path.join(dir, "index.db");
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, "a.md"), "See [[b]]");
  fs.writeFileSync(path.join(root, "b.md"), "x");
  indexVault(db, root);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
const link = () => fs.readFileSync(path.join(root, "a.md"), "utf8");
const updated = {
  path: "c.md",
  updated: ["a.md"],
  failed: 0,
  unchecked: false,
};

it("follows links with a healthy index", () => {
  expect(isIndexReady(db)).toBe(true);
  expect(renameWithLinks(root, db, "b.md", "c.md")).toEqual(updated);
  expect(link()).toBe("See [[c]]");
});

it.each(["damaged", "missing"])(
  "builds a %s index again before the rename, so links still follow",
  (state) => {
    for (const end of ["", "-wal", "-shm"])
      fs.rmSync(db + end, { force: true });
    if (state === "damaged") fs.writeFileSync(db, "not a database");
    expect(isIndexReady(db)).toBe(false);
    expect(renameWithLinks(root, db, "b.md", "c.md")).toEqual(updated);
    expect(link()).toBe("See [[c]]");
  },
);

it("says when the links could not be checked", () => {
  const index = openIndex(db);
  index.exec("DROP TABLE links");
  index.exec("CREATE TABLE links (other TEXT)");
  index.close();
  expect(renameWithLinks(root, db, "b.md", "c.md")).toMatchObject({
    path: "c.md",
    updated: [],
    unchecked: true,
  });
  expect(fs.existsSync(path.join(root, "c.md"))).toBe(true);
});
