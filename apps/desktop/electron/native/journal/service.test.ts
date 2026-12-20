import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DOCUMENT_CONFLICT_CODE } from "../../../shared/document-save";
import {
  journalEntryTitle,
  toggleJournalChecklistLine,
} from "../../../shared/journal";
import { journalNotePath } from "../../../src/features/journal/journal-notes";
import { MAX_SUPPORTED_FILE_SIZE } from "../constants";
import type { CopperError } from "../errors";
import { createFile } from "../files/service";
import { indexFilePath, indexVault, rebuildIndex } from "../index/indexer";
import { notePathByTitle, notesInFolder, searchNotes } from "../search";
import {
  archiveJournalEntry,
  createJournalEntry,
  deleteJournalEntry,
  listJournalEntries,
  listJournalProblems,
  restoreJournalEntry,
  updateJournalEntry,
} from "./service";

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function vault(): { root: string; db: string } {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "copper-journal-"));
  temps.push(parent);
  const root = path.join(parent, "Vault");
  fs.mkdirSync(root);
  return { root, db: path.join(parent, "index.db") };
}

const at = (iso: string) => new Date(iso);

function caught(run: () => unknown): CopperError {
  try {
    run();
  } catch (error) {
    return error as CopperError;
  }
  throw new Error("Expected the call to throw");
}

describe("journal service", () => {
  it("resolves older note titles beyond the recent 500 without exposing Journal", () => {
    const { root, db } = vault();
    const old = path.join(root, "meeting.md");
    fs.writeFileSync(old, "# Résumé Plan\n");
    fs.utimesSync(old, 1, 1);
    for (let i = 0; i < 500; i++)
      fs.writeFileSync(path.join(root, `recent-${i}.md`), "recent");
    createJournalEntry(root, db, "# Private");
    indexVault(db, root);
    expect(
      notesInFolder(db, "all").some((note) => note.path === "meeting.md"),
    ).toBe(false);
    expect(notePathByTitle(db, "résumé plan")).toBe("meeting.md");
    expect(notePathByTitle(db, "Private")).toBeNull();
  });

  it("stores an entry as one Markdown file under dated Journal storage", () => {
    const { root, db } = vault();
    const now = new Date(2026, 11, 20, 9, 42, 1);
    const entry = createJournalEntry(root, db, "Weekly focus #Copper\r\n", now);

    expect(entry.id).toMatch(/^20261220-094201-[0-9a-f]{4}$/);
    expect(entry.path).toBe(`.copper/journal/entries/2026/12/${entry.id}.md`);
    expect(entry.tags).toEqual(["copper"]);
    expect(entry.pinned).toBe(false);
    const source = fs.readFileSync(path.join(root, entry.path), "utf8");
    expect(source).toContain("type: journal");
    expect(source).toContain(`id: ${entry.id}`);
    expect(source).not.toContain("pinned");
    expect(source.endsWith("---\nWeekly focus #Copper\n")).toBe(true);
    expect(listJournalEntries(db).map((item) => item.id)).toEqual([entry.id]);
  });

  it("writes promoted multibyte notes without losing text or overwriting a collision", () => {
    const { root, db } = vault();
    const entry = createJournalEntry(root, db, "計".repeat(70));
    const title = journalEntryTitle(entry.body);
    const first = journalNotePath(title, new Set());
    createFile(root, first, "Existing");
    const second = journalNotePath(title, new Set([first]));
    createFile(root, second, entry.body);
    expect(fs.readFileSync(path.join(root, first), "utf8")).toBe("Existing");
    expect(fs.readFileSync(path.join(root, second), "utf8")).toBe(entry.body);
  });

  it("isolates circular YAML during scans and incremental indexing until corrected", () => {
    const { root, db } = vault();
    const entry = createJournalEntry(root, db, "Original");
    const file = path.join(root, entry.path);
    const original = fs.readFileSync(file, "utf8");
    fs.writeFileSync(
      file,
      original.replace(
        "type: journal",
        "type: journal\nextra: &row\n  ref: *row",
      ),
    );
    fs.writeFileSync(path.join(root, "Other.md"), "# Unrelated");
    indexVault(db, root);
    expect(notePathByTitle(db, "Unrelated")).toBe("Other.md");
    expect(listJournalEntries(db)).toEqual([]);
    const warning = [
      { path: entry.path, reason: expect.stringMatching(/frontmatter/i) },
    ];
    expect(listJournalProblems(root, db)).toEqual(warning);
    indexFilePath(db, root, entry.path);
    expect(listJournalProblems(root, db)).toEqual(warning);
    fs.writeFileSync(file, original);
    indexVault(db, root);
    expect(listJournalProblems(root, db)).toEqual([]);
    expect(listJournalEntries(db)).toEqual([entry]);
  });

  it.each(["", "\n"])(
    "keeps intentional blank lines (%j) after CRLF frontmatter",
    (leading) => {
      const { root, db } = vault();
      const entry = createJournalEntry(root, db, `${leading}- [ ] Task`);
      const file = path.join(root, entry.path);
      fs.writeFileSync(
        file,
        fs.readFileSync(file, "utf8").replaceAll("\n", "\r\n"),
      );
      indexFilePath(db, root, entry.path);
      const [current] = listJournalEntries(db);
      const updated = updateJournalEntry(root, db, entry.path, {
        body: toggleJournalChecklistLine(current.body, leading ? 1 : 0),
        expectedHash: current.hash,
      });
      expect(updated.body).toBe(`${leading}- [x] Task\n`);
      expect(listJournalEntries(db)).toEqual([updated]);
    },
  );

  it("rejects NUL before creating or overwriting an entry", () => {
    const { root, db } = vault();
    const body = "before\0after";
    expect(() => createJournalEntry(root, db, body)).toThrow(/NUL/);
    expect(fs.existsSync(path.join(root, ".copper"))).toBe(false);
    const entry = createJournalEntry(root, db, "Original");
    const file = path.join(root, entry.path);
    const bytes = fs.readFileSync(file);
    expect(() =>
      updateJournalEntry(root, db, entry.path, {
        body,
        expectedHash: entry.hash,
      }),
    ).toThrow(/NUL/);
    expect(fs.readFileSync(file)).toEqual(bytes);
    expect(listJournalEntries(db)).toEqual([entry]);
  });

  it.each([
    [0, "NUL"],
    [255, "UTF-8"],
  ] as const)(
    "isolates invalid Journal bytes (%i) and recovers on correction",
    (byte, reason) => {
      const { root, db } = vault();
      const good = createJournalEntry(root, db, "Readable");
      const bad = createJournalEntry(root, db, "Original #old");
      const file = path.join(root, bad.path);
      const original = fs.readFileSync(file);
      fs.appendFileSync(file, Buffer.from([byte]));
      indexFilePath(db, root, bad.path);
      const check = () => {
        expect(listJournalEntries(db)).toEqual([good]);
        expect(listJournalProblems(root, db)).toEqual([
          { path: bad.path, reason: expect.stringContaining(reason) },
        ]);
      };
      check();
      indexVault(db, root);
      check();
      fs.writeFileSync(file, original);
      indexVault(db, root);
      expect(listJournalProblems(root, db)).toEqual([]);
      expect(listJournalEntries(db)).toContainEqual(bad);
    },
  );

  it("reports external Journal files exceeding the native reader limit", () => {
    const { root, db } = vault();
    const entry = createJournalEntry(root, db, "Original");
    fs.truncateSync(path.join(root, entry.path), MAX_SUPPORTED_FILE_SIZE + 1);
    indexVault(db, root);
    expect(listJournalEntries(db)).toEqual([]);
    expect(listJournalProblems(root, db)).toEqual([
      { path: entry.path, reason: expect.stringContaining("25 MiB") },
    ]);
  });

  it("rejects empty and oversized entries without writing files", () => {
    const { root, db } = vault();
    expect(caught(() => createJournalEntry(root, db, "  \n\t")).message).toBe(
      "Journal entry is empty",
    );
    expect(
      caught(() => createJournalEntry(root, db, "x".repeat(70 * 1024))).message,
    ).toContain("64 KiB");
    expect(fs.existsSync(path.join(root, ".copper"))).toBe(false);
  });

  it.each(["edit", "archive", "restore", "delete"])(
    "keeps a committed %s when indexing fails",
    async (action) => {
      const { root, db } = vault();
      const initial = createJournalEntry(root, db, "Original");
      const before =
        action === "restore"
          ? archiveJournalEntry(root, db, initial.path)
          : initial;
      const blocked = path.join(root, "blocked");
      fs.writeFileSync(blocked, "file");
      const offline = path.join(blocked, "index.db");
      if (action === "delete") {
        const trash = vi.fn(async (file: string) => fs.unlinkSync(file));
        expect(
          await deleteJournalEntry(root, offline, before.path, trash),
        ).toEqual({ indexPending: true });
        expect(fs.existsSync(path.join(root, before.path))).toBe(false);
        indexFilePath(db, root, before.path);
        expect(listJournalEntries(db, { includeArchived: true })).toEqual([]);
        expect(trash).toHaveBeenCalledTimes(1);
        return;
      }
      const result =
        action === "edit"
          ? updateJournalEntry(root, offline, before.path, {
              body: "Edited",
              expectedHash: before.hash,
            })
          : action === "archive"
            ? archiveJournalEntry(root, offline, before.path, before.hash)
            : restoreJournalEntry(root, offline, before.path);
      expect(result.indexPending).toBe(true);
      expect(result.archived).toBe(action === "archive");
      expect(result.body.trim()).toBe(
        action === "edit" ? "Edited" : "Original",
      );
      for (const file of new Set([before.path, result.path]))
        indexFilePath(db, root, file);
      expect(listJournalEntries(db, { includeArchived: true })).toEqual([
        expect.objectContaining({
          path: result.path,
          hash: result.hash,
          body: result.body,
        }),
      ]);
    },
  );

  it("leaves the entry active when Trash fails", async () => {
    const { root, db } = vault();
    const entry = createJournalEntry(root, db, "Keep");
    await expect(
      deleteJournalEntry(root, db, entry.path, async () => {
        throw new Error("Trash unavailable");
      }),
    ).rejects.toThrow("Trash unavailable");
    expect(listJournalEntries(db)).toEqual([entry]);
    expect(fs.existsSync(path.join(root, entry.path))).toBe(true);
  });

  it("keeps the saved identity when the index is unavailable", () => {
    const { root, db } = vault();
    const blocked = path.join(root, "blocked");
    fs.writeFileSync(blocked, "not a directory");
    const saved = createJournalEntry(
      root,
      path.join(blocked, "index.db"),
      "Captured once",
    );
    expect(saved.indexPending).toBe(true);
    expect(fs.readFileSync(path.join(root, saved.path), "utf8")).toContain(
      "Captured once",
    );
    indexFilePath(db, root, saved.path);
    indexVault(db, root);
    expect(listJournalEntries(db)).toEqual([
      expect.objectContaining({
        path: saved.path,
        hash: saved.hash,
        body: saved.body,
      }),
    ]);
  });

  it("refuses missing and empty revisions before overwriting an external edit", () => {
    const { root, db } = vault();
    const entry = createJournalEntry(root, db, "Initial");
    const file = path.join(root, entry.path);
    fs.appendFileSync(file, "External");
    for (const expectedHash of [undefined, ""]) {
      expect(() =>
        Reflect.apply(updateJournalEntry, null, [
          root,
          db,
          entry.path,
          { body: "Stale", expectedHash },
        ]),
      ).toThrow();
      expect(fs.readFileSync(file, "utf8")).toContain("External");
    }
  });

  it("rejects paths that are not Journal entry files", () => {
    const { root, db } = vault();
    fs.writeFileSync(path.join(root, "notes.md"), "# Notes\n");
    for (const id of [
      "../../notes.md",
      "notes.md",
      ".copper/tasks/issues/ISSUE-1.md",
      ".copper/journal/entries/2026/12/../../../../notes.md",
      ".copper/journal/entries/2026/12/20261220-094201-zzzz.md",
    ]) {
      expect(
        caught(() =>
          updateJournalEntry(root, db, id, { expectedHash: "a".repeat(64) }),
        ).code,
      ).toBe("invalid");
    }
  });

  it("orders UTC offsets by instant and breaks ties by descending id", () => {
    const { root, db } = vault();
    const dir = path.join(root, ".copper/journal/entries/2026/12");
    fs.mkdirSync(dir, { recursive: true });
    for (const [suffix, created] of [
      ["aaaa", "2026-12-20T10:00:00+05:30"],
      ["bbbb", "2026-12-20T06:00:00Z"],
      ["cccc", "2026-12-20T01:00:00-05:00"],
    ]) {
      const id = `20261220-090000-${suffix}`;
      fs.writeFileSync(
        path.join(dir, `${id}.md`),
        `---\ntype: journal\nid: ${id}\ncreated: ${created}\n---\n${suffix}\n`,
      );
    }
    indexVault(db, root);
    expect(listJournalEntries(db).map((entry) => entry.body.trim())).toEqual([
      "cccc",
      "bbbb",
      "aaaa",
    ]);
  });

  it("lists newest first with checklist counts and nested tags", () => {
    const { root, db } = vault();
    const older = createJournalEntry(
      root,
      db,
      "Groceries #home/errands\n- [x] Oat milk\n- [ ] Lemons",
      at("2026-12-18T10:00:00Z"),
    );
    const newer = createJournalEntry(
      root,
      db,
      "Idea `#notatag` for #Copper",
      at("2026-12-20T10:00:00Z"),
    );
    const list = listJournalEntries(db);
    expect(list.map((item) => item.id)).toEqual([newer.id, older.id]);
    expect(list[1]).toMatchObject({
      tags: ["home/errands"],
      openTasks: 1,
      doneTasks: 1,
    });
    expect(list[0].tags).toEqual(["copper"]);
  });

  it("edits text, pins, and preserves unknown frontmatter", () => {
    const { root, db } = vault();
    const entry = createJournalEntry(
      root,
      db,
      "Draft",
      at("2026-12-20T09:00:00Z"),
    );
    const file = path.join(root, entry.path);
    fs.writeFileSync(
      file,
      fs
        .readFileSync(file, "utf8")
        .replace("---\nDraft", "mood: calm\n---\nDraft"),
    );
    indexFilePath(db, root, entry.path);
    const current = listJournalEntries(db)[0];
    const pinned = updateJournalEntry(
      root,
      db,
      entry.path,
      { pinned: true, expectedHash: current.hash },
      at("2026-12-20T09:05:00Z"),
    );
    expect(pinned.pinned).toBe(true);
    expect(pinned.updated).toBe(entry.updated);
    const edited = updateJournalEntry(
      root,
      db,
      entry.path,
      { body: "Final text", expectedHash: pinned.hash },
      at("2026-12-20T10:00:00Z"),
    );
    expect(edited.body).toBe("Final text\n");
    expect(edited.updated).toBe("2026-12-20T10:00:00.000Z");
    expect(edited.created).toBe(entry.created);
    const source = fs.readFileSync(file, "utf8");
    expect(source).toContain("mood: calm");
    expect(source).toContain("pinned: true");
    expect(listJournalEntries(db)[0]).toMatchObject({
      pinned: true,
      body: "Final text\n",
    });
  });

  it("refuses a stale write and leaves the newer file untouched", () => {
    const { root, db } = vault();
    const entry = createJournalEntry(root, db, "- [ ] Ship");
    const file = path.join(root, entry.path);
    const external = fs
      .readFileSync(file, "utf8")
      .replace("- [ ] Ship", "- [ ] Ship it today");
    fs.writeFileSync(file, external);

    const error = caught(() =>
      updateJournalEntry(root, db, entry.path, {
        body: "- [x] Ship",
        expectedHash: entry.hash,
      }),
    );
    expect(error.code).toBe(DOCUMENT_CONFLICT_CODE);
    expect(fs.readFileSync(file, "utf8")).toBe(external);
    const [latest] = listJournalEntries(db);
    expect(latest.body).toContain("Ship it today");
    expect(latest.hash).not.toBe(entry.hash);
  });

  it("refuses to archive a newer revision during conversion", () => {
    const { root, db } = vault();
    const entry = createJournalEntry(root, db, "First");
    fs.appendFileSync(path.join(root, entry.path), "Newer");
    expect(
      caught(() => archiveJournalEntry(root, db, entry.path, entry.hash)).code,
    ).toBe(DOCUMENT_CONFLICT_CODE);
    expect(fs.readFileSync(path.join(root, entry.path), "utf8")).toContain(
      "Newer",
    );
  });

  it("archives, restores and deletes entries", async () => {
    const { root, db } = vault();
    const entry = createJournalEntry(
      root,
      db,
      "Keep me",
      at("2026-11-02T08:00:00Z"),
    );
    const archived = archiveJournalEntry(root, db, entry.path);
    expect(archived.archived).toBe(true);
    expect(archived.path.startsWith(".copper/journal/archive/2026/11/")).toBe(
      true,
    );
    expect(fs.existsSync(path.join(root, entry.path))).toBe(false);
    expect(listJournalEntries(db)).toEqual([]);
    expect(
      listJournalEntries(db, { includeArchived: true }).map((item) => item.id),
    ).toEqual([entry.id]);

    const restored = restoreJournalEntry(root, db, archived.path);
    expect(restored).toMatchObject({
      id: entry.id,
      path: entry.path,
      archived: false,
      body: "Keep me\n",
    });

    const trashed: string[] = [];
    await deleteJournalEntry(root, db, restored.path, async (absolute) => {
      trashed.push(absolute);
      fs.rmSync(absolute);
    });
    expect(trashed).toEqual([path.join(fs.realpathSync(root), entry.path)]);
    expect(listJournalEntries(db, { includeArchived: true })).toEqual([]);
    expect(
      caught(() => restoreJournalEntry(root, db, archived.path)).code,
    ).toBe("not_found");
  });

  it("keeps both copies when an archive target already exists", () => {
    const { root, db } = vault();
    const entry = createJournalEntry(root, db, "One");
    const target = path.join(
      root,
      entry.path.replace("/entries/", "/archive/"),
    );
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, "---\ntype: journal\n---\nOther\n");
    expect(
      caught(() => archiveJournalEntry(root, db, entry.path)).message,
    ).toContain("Both files have been kept");
    expect(fs.existsSync(path.join(root, entry.path))).toBe(true);
  });

  it("indexes entries written by other programs and keeps them out of note search", () => {
    const { root, db } = vault();
    const relative = ".copper/journal/entries/2026/10/20261005-070000-abcd.md";
    fs.mkdirSync(path.join(root, path.dirname(relative)), { recursive: true });
    fs.writeFileSync(
      path.join(root, relative),
      "---\ntype: journal\nid: 20261005-070000-abcd\ncreated: 2026-10-05T07:00:00.000Z\n---\nzebracorn sighting #wildlife\n",
    );
    fs.writeFileSync(
      path.join(root, ".copper/journal/entries/2026/10/notes.md"),
      "---\ntype: journal\n---\nnot an entry\n",
    );
    fs.writeFileSync(path.join(root, "Visible.md"), "# Visible\n");

    indexVault(db, root);
    expect(listJournalEntries(db)).toMatchObject([
      {
        id: "20261005-070000-abcd",
        tags: ["wildlife"],
        created: "2026-10-05T07:00:00.000Z",
        updated: "2026-10-05T07:00:00.000Z",
      },
    ]);
    expect(searchNotes(db, "zebracorn")).toEqual([]);

    rebuildIndex(db, root);
    expect(listJournalEntries(db)).toHaveLength(1);
  });

  it("acts on the chosen copy when an id exists in both active and archive storage", async () => {
    const { root, db } = vault();
    const id = "20261220-090000-aaaa";
    const active = `.copper/journal/entries/2026/12/${id}.md`;
    const archived = `.copper/journal/archive/2026/12/${id}.md`;
    for (const [relative, text] of [
      [active, "active copy"],
      [archived, "archived copy"],
    ]) {
      fs.mkdirSync(path.join(root, path.dirname(relative)), {
        recursive: true,
      });
      fs.writeFileSync(
        path.join(root, relative),
        `---\ntype: journal\nid: ${id}\ncreated: 2026-12-20T09:00:00.000Z\n---\n${text}\n`,
      );
    }
    indexVault(db, root);
    expect(
      caught(() => restoreJournalEntry(root, db, archived)).message,
    ).toContain("Both files have been kept");
    const trashed: string[] = [];
    await deleteJournalEntry(root, db, archived, async (absolute) => {
      trashed.push(absolute);
      fs.rmSync(absolute);
    });
    expect(trashed).toEqual([path.join(fs.realpathSync(root), archived)]);
    expect(fs.readFileSync(path.join(root, active), "utf8")).toContain(
      "active copy",
    );
    expect(listJournalEntries(db, { includeArchived: true })).toMatchObject([
      { path: active, body: "active copy\n" },
    ]);
  });

  it("acts on an entry filed under an unexpected month folder", () => {
    const { root, db } = vault();
    const misfiled = ".copper/journal/entries/2026/11/20261220-100000-bbbb.md";
    fs.mkdirSync(path.join(root, path.dirname(misfiled)), { recursive: true });
    fs.writeFileSync(
      path.join(root, misfiled),
      "---\ntype: journal\nid: 20261220-100000-bbbb\ncreated: 2026-12-20T10:00:00.000Z\n---\nmisfiled\n",
    );
    indexVault(db, root);
    const archived = archiveJournalEntry(root, db, misfiled);
    expect(archived.path).toBe(
      ".copper/journal/archive/2026/11/20261220-100000-bbbb.md",
    );
    expect(restoreJournalEntry(root, db, archived.path).path).toBe(misfiled);
  });

  it.each(["statSync", "accessSync"] as const)(
    "isolates %s failures on unchanged Journal entries",
    (method) => {
      const { root, db } = vault();
      const entry = createJournalEntry(root, db, "Cached");
      const absolute = path.join(root, entry.path);
      fs.writeFileSync(path.join(root, "other.md"), "searchable");
      const original = fs[method];
      const spy = vi
        .spyOn(fs, method)
        .mockImplementation((...args: unknown[]) => {
          if (args[0] === absolute)
            throw Object.assign(new Error("denied"), { code: "EACCES" });
          return Reflect.apply(original, fs, args);
        });
      try {
        indexVault(db, root);
        expect(listJournalEntries(db)).toEqual([]);
        expect(listJournalProblems(root, db)).toEqual([
          { path: entry.path, reason: expect.stringContaining("EACCES") },
        ]);
        expect(searchNotes(db, "searchable")).toHaveLength(1);
      } finally {
        spy.mockRestore();
      }
      indexVault(db, root);
      expect(listJournalEntries(db)).toHaveLength(1);
      expect(listJournalProblems(root, db)).toEqual([]);
    },
  );

  it("isolates a denied Journal read, retries it and clears removed warnings", () => {
    const { root: folder, db } = vault();
    // Incremental indexing canonicalizes paths, including macOS temporary directories.
    const root = fs.realpathSync.native(folder);
    const entry = createJournalEntry(root, db, "Readable");
    const absolute = path.join(root, entry.path);
    fs.appendFileSync(absolute, " changed");
    fs.writeFileSync(path.join(root, "other.md"), "searchable");
    const read = fs.readFileSync;
    const spy = vi
      .spyOn(fs, "readFileSync")
      .mockImplementation((...args: Parameters<typeof fs.readFileSync>) => {
        if (String(args[0]) === absolute)
          throw Object.assign(new Error("permission denied"), {
            code: "EACCES",
          });
        return Reflect.apply(read, fs, args);
      });
    try {
      indexVault(db, root);
      expect(searchNotes(db, "searchable").map((note) => note.path)).toContain(
        "other.md",
      );
      expect(listJournalEntries(db)).toEqual([]);
      expect(listJournalProblems(root, db)).toEqual([
        { path: entry.path, reason: expect.stringContaining("EACCES") },
      ]);
      fs.unlinkSync(absolute);
      indexVault(db, root);
      expect(listJournalProblems(root, db)).toEqual([]);
      fs.writeFileSync(absolute, "---\ntype: journal\n---\nchanged");
      indexFilePath(db, root, entry.path);
      expect(listJournalProblems(root, db)).toHaveLength(1);
      spy.mockRestore();
      indexVault(db, root);
      expect(listJournalEntries(db)[0].body).toContain("changed");
      expect(listJournalProblems(root, db)).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it("reports Journal files that are not readable entries", () => {
    const { root, db } = vault();
    const dir = ".copper/journal/entries/2026/12";
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    const write = (name: string, text: string) =>
      fs.writeFileSync(path.join(root, dir, name), text);
    write(
      "20261220-090000-aaaa.md",
      "---\ntype: journal\ncreated: [oops\n---\nbad yaml\n",
    );
    write("20261220-090000-bbbb.md", "---\ntitle: x\n---\nno type\n");
    write("my notes.md", "---\ntype: journal\n---\nbad name\n");
    write("20261220-090000-cccc.md", "---\ntype: journal\n---\nfine\n");
    write(".20261220-090000-dddd.md.123.copper-tmp", "temp");
    indexVault(db, root);
    expect(listJournalEntries(db).map((entry) => entry.id)).toEqual([
      "20261220-090000-cccc",
    ]);
    const problems = listJournalProblems(root, db);
    expect(problems.map((problem) => problem.path)).toEqual([
      `${dir}/20261220-090000-aaaa.md`,
      `${dir}/20261220-090000-bbbb.md`,
      `${dir}/my notes.md`,
    ]);
    expect(problems[0].reason).toContain("could not be read");
    expect(problems[1].reason).toContain("type: journal");
    expect(problems[2].reason).toContain("not an entry id");
  });

  it("dates an entry without a created time from its id, also after edits", () => {
    const { root, db } = vault();
    const relative = ".copper/journal/entries/2026/10/20261005-073000-abcd.md";
    fs.mkdirSync(path.join(root, path.dirname(relative)), { recursive: true });
    fs.writeFileSync(
      path.join(root, relative),
      "---\ntype: journal\n---\n- [ ] task\n",
    );
    indexVault(db, root);
    const expected = new Date(2026, 9, 5, 7, 30, 0).toISOString();
    expect(listJournalEntries(db)[0].created).toBe(expected);
    const updated = updateJournalEntry(
      root,
      db,
      relative,
      { pinned: true, expectedHash: listJournalEntries(db)[0].hash },
      at("2026-12-20T10:00:00Z"),
    );
    expect(updated.created).toBe(expected);
    expect(listJournalEntries(db)[0].created).toBe(expected);
  });
});
