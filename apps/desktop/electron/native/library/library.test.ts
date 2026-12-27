import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseHighlights } from "../../../src/features/library/pdf-highlights";
import { archiveFile } from "../files/service";
import { indexVault } from "../index/indexer";
import {
  createCompanionNote,
  ensureCompanionNote,
  followLibraryRename,
  importPdf,
  openLibraryNote,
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
      '---\ntype: library-item\nsource: "Library/Inbox/Deep Paper.pdf"\nadded: 2026-12-23\nreading: unread\n---\n\n# Deep Paper\n\n[Open PDF](Deep%20Paper.pdf)\n',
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
    expect(() =>
      importPdf(root, "Archive/PDFs", externalPdf(), "2026-12-23"),
    ).toThrow("outside Archive");
    expect(fs.readdirSync(root)).toEqual([]);
  });

  it("gives a PDF one note, however often it is asked for", () => {
    const root = tmp("copper-lib-");
    const dbPath = path.join(tmp("copper-db-"), "index.sqlite");
    fs.writeFileSync(path.join(root, "paper.pdf"), "%PDF-1.4");
    const ensure = () =>
      ensureCompanionNote(root, dbPath, "paper.pdf", "2026-12-24").notePath;
    expect([ensure(), ensure()]).toEqual(["paper.md", "paper.md"]);
    fs.renameSync(path.join(root, "paper.md"), path.join(root, "Mine.md"));
    indexVault(dbPath, root);
    expect(ensure()).toBe("Mine.md");
    // Deleted before the index noticed.
    fs.rmSync(path.join(root, "Mine.md"));
    expect(ensure()).toBe("paper.md");
  });

  it("refuses a PDF that the reader could not open, without copying it", () => {
    const root = tmp("copper-lib-");
    const big = externalPdf("big.pdf");
    fs.truncateSync(big, 200 * 1024 * 1024 + 1);
    expect(() => importPdf(root, "Library", big, "2026-12-23")).toThrow(
      "200 MiB",
    );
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

describe("openLibraryNote", () => {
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
    const find = (pdf: string) => openLibraryNote(root, dbPath, pdf);
    expect(find("Library/Inbox/x.pdf")).toBe("Notes/x.md");
    // The note's own PDF still exists, so another x.pdf is a different paper.
    expect(find("Elsewhere/x.pdf")).toBeNull();
    fs.mkdirSync(path.join(root, "Elsewhere"));
    fs.renameSync(
      path.join(root, item.pdfPath),
      path.join(root, "Elsewhere/x.pdf"),
    );
    expect(find("Elsewhere/x.pdf")).toBe("Notes/x.md");
    expect(find("Library/Inbox/other.pdf")).toBeNull();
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
    expect(openLibraryNote(root, dbPath, "Library/new.pdf")).toBe(
      item.notePath,
    );
  });

  function setup() {
    const root = tmp("copper-lib-");
    const dbPath = path.join(tmp("copper-db-"), "index.sqlite");
    fs.mkdirSync(path.join(root, "A"));
    fs.mkdirSync(path.join(root, "B"));
    fs.writeFileSync(path.join(root, "A/paper.pdf"), "%PDF-1.4");
    createCompanionNote(root, "A/paper.pdf", "2026-12-23");
    fs.appendFileSync(
      path.join(root, "A/paper.md"),
      "\n## Highlights\n\n> quote\n> [p. 2](paper.pdf#page=2&n=2)\n\n[other](more.pdf) [web](https://a.test/paper.pdf)\n",
    );
    indexVault(dbPath, root);
    const rename = (from: string, to: string) => {
      fs.renameSync(path.join(root, from), path.join(root, to));
      followLibraryRename(root, dbPath, from, to);
    };
    const read = (note: string) =>
      fs.readFileSync(path.join(root, note), "utf8");
    return { root, dbPath, rename, read };
  }

  it("keeps highlights and links working when the PDF is renamed or moved", () => {
    const { rename, read } = setup();
    rename("A/paper.pdf", "B/New (1) #2.pdf");
    const note = read("A/paper.md");
    expect(note).toContain("[Open PDF](../B/New%20%281%29%20%232.pdf)");
    expect(parseHighlights(note, "A/paper.md", "B/New (1) #2.pdf")).toEqual([
      { quote: "quote", page: 2, occurrence: 2 },
    ]);
    expect(note).toContain("[other](more.pdf) [web](https://a.test/paper.pdf)");
  });

  it("keeps the color and the area of a highlight when the PDF moves", () => {
    const { root, rename, read } = setup();
    const note = path.join(root, "A/paper.md");
    fs.appendFileSync(
      note,
      "\n> ![Page 3](a.png)\n> [p. 3](paper.pdf#page=3&area=1,2,3,4&color=green)\n",
    );
    rename("A/paper.pdf", "B/new.pdf");
    expect(
      parseHighlights(read("A/paper.md"), "A/paper.md", "B/new.pdf"),
    ).toEqual([
      { quote: "quote", page: 2, occurrence: 2 },
      {
        quote: "![Page 3](a.png)",
        page: 3,
        occurrence: 1,
        area: { x: 1, y: 2, width: 3, height: 4 },
        color: "green",
      },
    ]);
  });

  it("keeps them working when the note moves", () => {
    const { rename, read } = setup();
    rename("A/paper.md", "B/paper.md");
    const note = read("B/paper.md");
    expect(parseHighlights(note, "B/paper.md", "A/paper.pdf")).toHaveLength(1);
    expect(note).toContain('source: "A/paper.pdf"');
  });

  it("follows a folder that holds both", () => {
    const { rename, read } = setup();
    rename("A", "C");
    const note = read("C/paper.md");
    expect(note).toContain("source: C/paper.pdf");
    expect(note).toContain("[Open PDF](paper.pdf)");
    expect(parseHighlights(note, "C/paper.md", "C/paper.pdf")).toHaveLength(1);
  });

  it("repairs links after a move outside Copper, then follows renames", () => {
    const { root, dbPath, rename, read } = setup();
    fs.renameSync(
      path.join(root, "A/paper.pdf"),
      path.join(root, "B/paper.pdf"),
    );
    expect(openLibraryNote(root, dbPath, "B/paper.pdf")).toBe("A/paper.md");
    const shown = (note: string, pdf: string) =>
      parseHighlights(read(note), note, pdf);
    expect(shown("A/paper.md", "B/paper.pdf")).toHaveLength(1);
    expect(read("A/paper.md")).toContain("[other](more.pdf)");
    rename("B/paper.pdf", "B/new.pdf");
    expect(openLibraryNote(root, dbPath, "B/new.pdf")).toBe("A/paper.md");
    expect(shown("A/paper.md", "B/new.pdf")).toHaveLength(1);

    // The note moves, and its relative links with it.
    fs.renameSync(path.join(root, "A/paper.md"), path.join(root, "paper.md"));
    indexVault(dbPath, root);
    expect(openLibraryNote(root, dbPath, "B/new.pdf")).toBe("paper.md");
    expect(shown("paper.md", "B/new.pdf")).toHaveLength(1);
    const before = fs.statSync(path.join(root, "paper.md")).mtimeMs;
    openLibraryNote(root, dbPath, "B/new.pdf");
    expect(fs.statSync(path.join(root, "paper.md")).mtimeMs).toBe(before);
  });

  it("finds an archived note, follows renames and restores it", () => {
    const { root, dbPath, rename, read } = setup();
    const archived = archiveFile(root, "A/paper.md");
    indexVault(dbPath, root);
    expect(openLibraryNote(root, dbPath, "A/paper.pdf")).toBe(archived);
    rename("A/paper.pdf", "B/new.pdf");
    expect(openLibraryNote(root, dbPath, "B/new.pdf")).toBe(archived);
    expect(read(archived)).toContain("[Open PDF](../B/new.pdf)");

    // Its old name was taken since.
    fs.writeFileSync(path.join(root, "A/paper.md"), "mine");
    const ensure = () => ensureCompanionNote(root, dbPath, "B/new.pdf", "x");
    expect(ensure()).toEqual({
      pdfPath: "B/new.pdf",
      notePath: "A/paper-2.md",
      restoredFrom: archived,
    });
    expect(fs.existsSync(path.join(root, archived))).toBe(false);
    expect(read("A/paper.md")).toBe("mine");
    expect(
      parseHighlights(read("A/paper-2.md"), "A/paper-2.md", "B/new.pdf"),
    ).toHaveLength(1);
    expect(ensure()).toEqual({
      pdfPath: "B/new.pdf",
      notePath: "A/paper-2.md",
    });
  });

  it("prefers a note that is not archived", () => {
    const { root, dbPath } = setup();
    archiveFile(root, "A/paper.md");
    createCompanionNote(root, "A/paper.pdf", "2026-12-24");
    indexVault(dbPath, root);
    expect(ensureCompanionNote(root, dbPath, "A/paper.pdf", "x")).toEqual({
      pdfPath: "A/paper.pdf",
      notePath: "A/paper.md",
    });
  });

  it("leaves another paper's note alone when the names match", () => {
    const { root, rename, read } = setup();
    fs.writeFileSync(path.join(root, "B/paper.pdf"), "%PDF-1.4");
    const before = read("A/paper.md");
    rename("B/paper.pdf", "B/other.pdf");
    expect(read("A/paper.md")).toBe(before);
  });
});
