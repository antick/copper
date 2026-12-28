import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { indexVault } from "../index/indexer";
import { readWaitingPdfs } from "../index/pdf-index";
import { pdfTextReader } from "../index/pdf-text";
import { testPdf } from "../index/test-pdf";
import { createCompanionNote } from "./library";
import { readingItems } from "./reading-list";

let dir: string;
let root: string;
let db: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-reading-"));
  root = path.join(dir, "v");
  db = path.join(dir, "index.db");
  fs.mkdirSync(root);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
const write = (name: string, contents: string | Buffer) => {
  fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  fs.writeFileSync(path.join(root, name), contents);
};
const pdfNote = (source: string, more = "") =>
  `---\ntype: library-item\nsource: "${source}"\n${more}---\n\n# Paper\n`;

it("lists PDFs and clipped pages with their state, pages and words", async () => {
  write("Library/paper.pdf", testPdf([["one"], ["two"], ["three"]]));
  write("Library/paper.md", pdfNote("Library/paper.pdf", "reading: reading\n"));
  write(
    "Library/page.md",
    '---\ntype: web-clip\nsource: "https://www.example.org/a"\nreading: unread\n---\n\nFour words are here.\n',
  );
  // From before the list, or with a value that Copper does not know.
  write("Library/old.md", '---\ntype: web-clip\nsource: "bad"\n---\n\nOld.\n');
  write("other.md", "---\nreading: unread\n---\n\nNot from the Library.\n");
  write(
    "Archive/gone.md",
    "---\ntype: web-clip\nreading: unread\n---\n\nArchived.\n",
  );
  indexVault(db, root);
  const reader = pdfTextReader();
  await readWaitingPdfs(db, root, reader);
  reader.stop();
  const items = readingItems(db).sort((a, b) => a.path.localeCompare(b.path));
  expect(items).toMatchObject([
    { kind: "page", path: "Library/old.md", state: null },
    {
      kind: "page",
      path: "Library/page.md",
      state: "unread",
      site: "example.org",
      words: 4,
    },
    {
      kind: "pdf",
      path: "Library/paper.pdf",
      note: "Library/paper.md",
      title: "Paper",
      state: "reading",
      pages: 3,
    },
  ]);
  expect(items).toHaveLength(3);
  expect(items[0]).not.toHaveProperty("site");
  expect(readingItems(db, ["Library"])).toEqual([]);
});

it("finds a PDF that another program moved, and leaves out one that is gone", () => {
  write("New/paper.pdf", testPdf([["one"]]));
  write("paper.md", pdfNote("Old/paper.pdf", "reading: done\n"));
  write("lost.md", pdfNote("Old/lost.pdf", "reading: unread\n"));
  write("odd.md", pdfNote("New/paper.pdf", "reading: later\n"));
  indexVault(db, root);
  expect(readingItems(db).map((item) => item.path)).toEqual(["New/paper.pdf"]);
});

it("gives a PDF to the note that names its place", () => {
  write("Library/paper.pdf", testPdf([["one"]]));
  write("real.md", pdfNote("Library/paper.pdf", "reading: reading\n"));
  write("left.md", pdfNote("Old/paper.pdf", "reading: unread\n"));
  // The newest note comes first.
  fs.utimesSync(path.join(root, "real.md"), 1_000, 1_000);
  indexVault(db, root);
  expect(readingItems(db)).toMatchObject([
    { note: "real.md", state: "reading" },
  ]);
});

it("does not put an old PDF on the list when it gets a note", () => {
  write("old.pdf", testPdf([["one"]]));
  createCompanionNote(root, "old.pdf", "2026-12-28");
  indexVault(db, root);
  expect(readingItems(db)).toMatchObject([{ path: "old.pdf", state: null }]);
});
