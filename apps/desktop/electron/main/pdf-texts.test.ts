import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { indexVault } from "../native/index/indexer";
import { testPdf } from "../native/index/test-pdf";
import { searchPassages } from "../native/passage-search";
import { readPdfTexts, stopPdfTexts } from "./pdf-texts";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-pdf-run-"));
});
afterEach(() => {
  stopPdfTexts();
  fs.rmSync(dir, { recursive: true, force: true });
});
function vault(name: string, word: string) {
  const root = path.join(dir, name);
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, "a.pdf"), testPdf([[word]]));
  const db = path.join(dir, `${name}.db`);
  indexVault(db, root);
  return { root, db };
}
const found = async (db: string, word: string) =>
  (await searchPassages(db, word)).length;

it("reads the PDFs of the open Vault and of the next one", async () => {
  const one = vault("one", "gardens");
  const two = vault("two", "harbors");
  readPdfTexts(one.db, one.root, 0);
  await vi.waitFor(async () => expect(await found(one.db, "gardens")).toBe(1));
  readPdfTexts(two.db, two.root, 0);
  await vi.waitFor(async () => expect(await found(two.db, "harbors")).toBe(1));
  // A PDF that comes later is read too.
  fs.writeFileSync(path.join(two.root, "b.pdf"), testPdf([["bridges"]]));
  indexVault(two.db, two.root);
  readPdfTexts(two.db, two.root, 0);
  await vi.waitFor(async () => expect(await found(two.db, "bridges")).toBe(1));
});

it("reads nothing more after the Vault closes", async () => {
  const one = vault("one", "gardens");
  readPdfTexts(one.db, one.root, 5);
  stopPdfTexts();
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(await found(one.db, "gardens")).toBe(0);
});
