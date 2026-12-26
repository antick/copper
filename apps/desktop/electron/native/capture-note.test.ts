import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { captureNote } from "./capture-note";
import { searchNotes } from "./search";

let parent: string;
let root: string;
let db: string;
beforeEach(() => {
  parent = fs.mkdtempSync(path.join(os.tmpdir(), "copper-capture-"));
  root = path.join(parent, "Vault");
  db = path.join(parent, "index.db");
  fs.mkdirSync(root);
});
afterEach(() => fs.rmSync(parent, { recursive: true, force: true }));
const read = (relative: string) =>
  fs.readFileSync(path.join(root, relative), "utf8");

it("names the note after its first line and never replaces one", () => {
  expect(captureNote(root, db, "# Garden: plan?\n\nBeans\n")).toBe(
    "Garden plan.md",
  );
  expect(read("Garden plan.md")).toBe("# Garden: plan?\n\nBeans\n");
  expect(captureNote(root, db, "garden plan")).toBe("garden plan 2.md");
  expect(read("Garden plan.md")).toContain("Beans");
  expect(searchNotes(db, "beans").map((hit) => hit.path)).toEqual([
    "Garden plan.md",
  ]);
});

it("uses the Inbox folder when there is one", () => {
  fs.mkdirSync(path.join(root, "Inbox"));
  expect(captureNote(root, db, "../../escape")).toBe("Inbox/escape.md");
  expect(captureNote(root, db, "- [ ] ???")).toBe("Inbox/Note.md");
});

it("does not follow an Inbox that leads out of the Vault", () => {
  const outside = path.join(parent, "outside");
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(root, "Inbox"));
  expect(captureNote(root, db, "Safe")).toBe("Safe.md");
  expect(fs.readdirSync(outside)).toEqual([]);
});

it("needs text", () => {
  expect(() => captureNote(root, db, " \n ")).toThrow(/no text/);
});
