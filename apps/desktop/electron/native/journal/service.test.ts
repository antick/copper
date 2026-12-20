import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DOCUMENT_CONFLICT_CODE } from "../../../shared/document-save";
import type { CopperError } from "../errors";
import { indexFilePath, indexVault, rebuildIndex } from "../index/indexer";
import { searchNotes } from "../search";
import {
  archiveJournalEntry,
  createJournalEntry,
  deleteJournalEntry,
  listJournalEntries,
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

  it("rejects ids that could address files outside Journal storage", () => {
    const { root, db } = vault();
    for (const id of ["../../notes", "ISSUE-1", "20261220-094201-zzzz"]) {
      expect(caught(() => updateJournalEntry(root, db, id, {})).code).toBe(
        "invalid",
      );
    }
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
      entry.id,
      { pinned: true, expectedHash: current.hash },
      at("2026-12-20T09:05:00Z"),
    );
    expect(pinned.pinned).toBe(true);
    expect(pinned.updated).toBe(entry.updated);
    const edited = updateJournalEntry(
      root,
      db,
      entry.id,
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
      updateJournalEntry(root, db, entry.id, {
        body: "- [x] Ship",
        expectedHash: entry.hash,
      }),
    );
    expect(error.code).toBe(DOCUMENT_CONFLICT_CODE);
    expect(fs.readFileSync(file, "utf8")).toBe(external);
  });

  it("archives, restores and deletes entries", async () => {
    const { root, db } = vault();
    const entry = createJournalEntry(
      root,
      db,
      "Keep me",
      at("2026-11-02T08:00:00Z"),
    );
    const archived = archiveJournalEntry(root, db, entry.id);
    expect(archived.archived).toBe(true);
    expect(archived.path.startsWith(".copper/journal/archive/2026/11/")).toBe(
      true,
    );
    expect(fs.existsSync(path.join(root, entry.path))).toBe(false);
    expect(listJournalEntries(db)).toEqual([]);
    expect(
      listJournalEntries(db, { includeArchived: true }).map((item) => item.id),
    ).toEqual([entry.id]);

    const restored = restoreJournalEntry(root, db, entry.id);
    expect(restored).toMatchObject({
      id: entry.id,
      path: entry.path,
      archived: false,
      body: "Keep me\n",
    });

    const trashed: string[] = [];
    await deleteJournalEntry(root, db, entry.id, async (absolute) => {
      trashed.push(absolute);
      fs.rmSync(absolute);
    });
    expect(trashed).toEqual([path.join(fs.realpathSync(root), entry.path)]);
    expect(listJournalEntries(db, { includeArchived: true })).toEqual([]);
    expect(caught(() => restoreJournalEntry(root, db, entry.id)).code).toBe(
      "not_found",
    );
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
      caught(() => archiveJournalEntry(root, db, entry.id)).message,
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
});
