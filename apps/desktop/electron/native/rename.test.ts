import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { MAX_SUPPORTED_FILE_SIZE } from "./constants";
import { isIndexReady, openIndex } from "./index/db";
import { indexVault } from "./index/indexer";
import { previewRename, renameWithLinks, undoRename } from "./rename";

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

it("previews folder moves without writing and undoes only the reviewed links", () => {
  fs.mkdirSync(path.join(root, "Old"));
  const text = "[[B|alias]] [target](../b.md) [a](../a.md)";
  fs.writeFileSync(path.join(root, "Old", "c.md"), text);
  const preview = previewRename(root, db, "Old", "New/Sub");
  expect(preview.updated).toEqual(["Old/c.md"]);
  expect(fs.readFileSync(path.join(root, "Old/c.md"), "utf8")).toBe(text);
  expect(fs.existsSync(path.join(root, "New"))).toBe(false);
  const result = renameWithLinks(root, db, "Old", "New/Sub", preview.review);
  expect(fs.readFileSync(path.join(root, "New/Sub/c.md"), "utf8")).toContain(
    "../../b.md",
  );
  expect(result.undo).toBeTruthy();
  const undo = () => undoRename(root, db, "New/Sub", "Old", result.undo ?? "");
  undo();
  expect(fs.readFileSync(path.join(root, "Old/c.md"), "utf8")).toBe(text);
  expect(undo).toThrow(/expired/);
});

it("rejects stale reviews and restores exact original link spelling", () => {
  const preview = previewRename(root, db, "b.md", "c.md");
  const text = "[[B#Link|look]] [b](<b.md>) [[c]]";
  fs.writeFileSync(path.join(root, "a.md"), text);
  expect(() =>
    renameWithLinks(root, db, "b.md", "c.md", preview.review),
  ).toThrow(/changed/);
  expect(link()).toBe(text);
  const current = previewRename(root, db, "b.md", "c.md");
  const result = renameWithLinks(root, db, "b.md", "c.md", current.review);
  expect(link()).toContain("[[c#Link|look]]");
  undoRename(root, db, "c.md", "b.md", result.undo ?? "");
  expect(link()).toBe(text);
});

it.each(["a.md", "c.md"])("refuses to undo after a change to %s", (name) => {
  const { review } = previewRename(root, db, "b.md", "c.md");
  const result = renameWithLinks(root, db, "b.md", "c.md", review);
  fs.writeFileSync(path.join(root, name), "Changed outside Copper");
  expect(() => undoRename(root, db, "c.md", "b.md", result.undo ?? "")).toThrow(
    /changed/,
  );
  expect(fs.existsSync(path.join(root, "b.md"))).toBe(false);
  expect(fs.readFileSync(path.join(root, name), "utf8")).toBe(
    "Changed outside Copper",
  );
});

it("reviews board cards and PDF companion properties and restores their exact text", () => {
  const board = JSON.stringify({
    nodes: [
      {
        id: "f",
        type: "file",
        file: "book.pdf",
        x: 0,
        y: 0,
        width: 1,
        height: 1,
      },
    ],
    edges: [],
  });
  const note =
    '---\ntype: library-item\nsource: "book.pdf"\n---\n[read](book.pdf)';
  fs.writeFileSync(path.join(root, "book.pdf"), "%PDF-1.4");
  fs.writeFileSync(path.join(root, "board.canvas"), board);
  fs.writeFileSync(path.join(root, "reading.md"), note);
  const preview = previewRename(root, db, "book.pdf", "new.pdf");
  expect(preview.updated.sort()).toEqual(["board.canvas", "reading.md"]);
  const result = renameWithLinks(
    root,
    db,
    "book.pdf",
    "new.pdf",
    preview.review,
  );
  expect(fs.readFileSync(path.join(root, "reading.md"), "utf8")).not.toContain(
    "book.pdf",
  );
  expect(fs.readFileSync(path.join(root, "board.canvas"), "utf8")).toContain(
    "new.pdf",
  );
  undoRename(root, db, "new.pdf", "book.pdf", result.undo ?? "");
  expect(fs.readFileSync(path.join(root, "reading.md"), "utf8")).toBe(note);
  expect(fs.readFileSync(path.join(root, "board.canvas"), "utf8")).toBe(board);
});

it("warns about an unreadable board even when no edits are found", () => {
  fs.writeFileSync(path.join(root, "broken.canvas"), "{");
  const preview = previewRename(root, db, "a.md", "new.md");
  expect(preview).toMatchObject({ unchecked: true, updated: [] });
  const result = renameWithLinks(root, db, "a.md", "new.md", preview.review);
  expect(result).toMatchObject({ unchecked: true, updated: [] });
  expect(fs.readFileSync(path.join(root, "broken.canvas"), "utf8")).toBe("{");
});

it("warns about an unreadable companion and still updates healthy companions", () => {
  const note = "---\ntype: library-item\nsource: book.pdf\n---\n";
  // The index can read the properties, but the editor requires valid UTF-8.
  const broken = Buffer.concat([Buffer.from(note), Buffer.from([0xff])]);
  fs.writeFileSync(path.join(root, "book.pdf"), "%PDF-1.4");
  fs.writeFileSync(path.join(root, "broken.md"), broken);
  fs.writeFileSync(path.join(root, "reading.md"), note);
  const preview = previewRename(root, db, "book.pdf", "new.pdf");
  expect(preview).toMatchObject({ unchecked: true, updated: ["reading.md"] });
  const result = renameWithLinks(
    root,
    db,
    "book.pdf",
    "new.pdf",
    preview.review,
  );
  expect(result).toMatchObject({ unchecked: true, updated: ["reading.md"] });
  expect(fs.readFileSync(path.join(root, "reading.md"), "utf8")).toContain(
    "new.pdf",
  );
  expect(fs.readFileSync(path.join(root, "broken.md"))).toEqual(broken);
});

it("requires a new review when an oversized board prevents inspection", () => {
  const { review } = previewRename(root, db, "b.md", "c.md");
  const board = path.join(root, "large.canvas");
  fs.writeFileSync(board, "");
  fs.truncateSync(board, MAX_SUPPORTED_FILE_SIZE + 1);
  expect(() => renameWithLinks(root, db, "b.md", "c.md", review)).toThrow(
    /changed/,
  );
  expect(link()).toBe("See [[b]]");
  const preview = previewRename(root, db, "b.md", "c.md");
  expect(preview).toMatchObject({ unchecked: true, updated: ["a.md"] });
});
