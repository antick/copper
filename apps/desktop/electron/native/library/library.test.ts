import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { indexVault } from "../index/indexer";
import {
  createCompanionNote,
  findLibraryNote,
  followLibraryRename,
  importPdf,
} from "./library";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tmp(prefix: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

function externalPdf(name = "Deep Paper.pdf") {
  const file = path.join(tmp("copper-src-"), name);
  fs.writeFileSync(file, "%PDF-1.7\nbody");
  return file;
}

describe("library import", () => {
  it("copies the PDF into the library folder with a companion note", () => {
    const root = tmp("copper-lib-");
    const item = importPdf(root, "Library/Inbox", externalPdf(), "2026-12-23");
    expect(item).toEqual({
      pdfPath: "Library/Inbox/Deep Paper.pdf",
      notePath: "Library/Inbox/Deep Paper.md",
    });
    expect(
      fs.readFileSync(path.join(root, "Library/Inbox/Deep Paper.pdf"), "utf8"),
    ).toBe("%PDF-1.7\nbody");
    expect(
      fs.readFileSync(path.join(root, "Library/Inbox/Deep Paper.md"), "utf8"),
    ).toBe(
      '---\ntype: library-item\nsource: "Library/Inbox/Deep Paper.pdf"\nadded: 2026-12-23\n---\n\n# Deep Paper\n\n[Open PDF](Deep%20Paper.pdf)\n',
    );
  });

  it("adds the same numeric suffix to both files when either name is taken", () => {
    const root = tmp("copper-lib-");
    fs.mkdirSync(path.join(root, "Library/Inbox"), { recursive: true });
    fs.writeFileSync(path.join(root, "Library/Inbox/paper.md"), "mine");
    const source = externalPdf("paper.pdf");
    const first = importPdf(root, "Library/Inbox", source, "2026-12-23");
    expect(first.pdfPath).toBe("Library/Inbox/paper-2.pdf");
    expect(first.notePath).toBe("Library/Inbox/paper-2.md");
    const second = importPdf(root, "Library/Inbox", source, "2026-12-23");
    expect(second.pdfPath).toBe("Library/Inbox/paper-3.pdf");
    expect(
      fs.readFileSync(path.join(root, "Library/Inbox/paper.md"), "utf8"),
    ).toBe("mine");
  });

  it("rejects files that are not PDFs and folders outside the Vault", () => {
    const root = tmp("copper-lib-");
    const fake = path.join(tmp("copper-src-"), "fake.pdf");
    fs.writeFileSync(fake, "<html>");
    expect(() => importPdf(root, "Library", fake, "2026-12-23")).toThrow(
      "File contents are not a PDF",
    );
    expect(() =>
      importPdf(root, "../outside", externalPdf(), "2026-12-23"),
    ).toThrow();
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it("creates a companion note for a PDF already in the Vault", () => {
    const root = tmp("copper-lib-");
    fs.mkdirSync(path.join(root, "Papers"));
    fs.writeFileSync(path.join(root, "Papers/a (1).pdf"), "%PDF-1.4");
    fs.writeFileSync(path.join(root, "Papers/a (1).md"), "taken");
    const item = createCompanionNote(root, "Papers/a (1).pdf", "2026-12-23");
    expect(item.notePath).toBe("Papers/a (1)-2.md");
    expect(fs.readFileSync(path.join(root, item.notePath), "utf8")).toContain(
      "[Open PDF](a%20%281%29.pdf)",
    );
    expect(() => createCompanionNote(root, "Papers/a (1).md", "x")).toThrow();
  });
});

describe("findLibraryNote", () => {
  it("finds the note by source, then by file name after a move", () => {
    const root = tmp("copper-lib-");
    const dbPath = path.join(tmp("copper-db-"), "index.sqlite");
    const item = importPdf(
      root,
      "Library/Inbox",
      externalPdf("x.pdf"),
      "2026-12-23",
    );
    fs.mkdirSync(path.join(root, "Notes"));
    fs.renameSync(
      path.join(root, item.notePath),
      path.join(root, "Notes/x.md"),
    );
    indexVault(dbPath, root);
    expect(findLibraryNote(dbPath, "Library/Inbox/x.pdf")).toBe("Notes/x.md");
    expect(findLibraryNote(dbPath, "Elsewhere/x.pdf")).toBe("Notes/x.md");
    expect(findLibraryNote(dbPath, "Library/Inbox/other.pdf")).toBeNull();
  });
});

describe("followLibraryRename", () => {
  it("points the companion note at the renamed PDF", () => {
    const root = tmp("copper-lib-");
    const dbPath = path.join(tmp("copper-db-"), "index.sqlite");
    const item = importPdf(
      root,
      "Library",
      externalPdf("old.pdf"),
      "2026-12-23",
    );
    indexVault(dbPath, root);
    fs.renameSync(
      path.join(root, item.pdfPath),
      path.join(root, "Library/new.pdf"),
    );
    followLibraryRename(root, dbPath, item.pdfPath, "Library/new.pdf");
    expect(fs.readFileSync(path.join(root, item.notePath), "utf8")).toContain(
      "source: Library/new.pdf",
    );
    expect(findLibraryNote(dbPath, "Library/new.pdf")).toBe(item.notePath);
  });
});
