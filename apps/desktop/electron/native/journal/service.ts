import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DOCUMENT_CONFLICT_CODE } from "../../../shared/document-save";
import {
  analyzeJournalBody,
  compareJournalEntries,
  isArchivedJournalPath,
  isJournalSourcePath,
  isJournalTagPath,
  JOURNAL_ARCHIVE_DIR,
  JOURNAL_ENTRIES_DIR,
  JOURNAL_TYPE,
  journalEntryPath,
  journalIdDate,
  journalIdStem,
  MAX_JOURNAL_BODY_BYTES,
} from "../../../shared/journal";
import { atomicWrite } from "../atomic-write";
import { CopperError } from "../errors";
import { readFile, saveFile } from "../files/service";
import { openIndex } from "../index/db";
import { indexFilePath, removeIndexedPath } from "../index/indexer";
import {
  type Frontmatter,
  parseFrontmatter,
  writeFrontmatter,
} from "../markdown/frontmatter";
import { resolveInVault, toPosix } from "../path";
import { plainForm } from "../text-form";

export interface JournalEntry {
  id: string;
  path: string;
  body: string;
  created: string;
  updated: string;
  pinned: boolean;
  archived: boolean;
  tags: string[];
  openTasks: number;
  doneTasks: number;
  /** Content hash of the file, passed back as `expectedHash` on update. */
  hash: string;
  /** The file was saved but the derived index needs a retry. */
  indexPending?: boolean;
}

export interface UpdateJournalEntryInput {
  body?: string;
  pinned?: boolean;
  expectedHash: string;
}

type TrashBackend = (absolute: string) => Promise<void>;

/**
 * Entries are addressed by their exact file path, so an id that exists in
 * both active and archived storage, or a file in an unexpected month folder,
 * still acts on the file the user chose. Only Journal entry files qualify.
 */
function requireEntryPath(root: string, input: string): string {
  const relative = toPosix(input);
  if (!isJournalSourcePath(relative))
    throw CopperError.invalid("Not a Journal entry file");
  if (!fs.existsSync(resolveInVault(root, relative)))
    throw CopperError.notFound("Journal entry no longer exists");
  return relative;
}

function counterpartPath(relative: string, archived: boolean): string {
  return archived
    ? relative.replace(`${JOURNAL_ENTRIES_DIR}/`, `${JOURNAL_ARCHIVE_DIR}/`)
    : relative.replace(`${JOURNAL_ARCHIVE_DIR}/`, `${JOURNAL_ENTRIES_DIR}/`);
}

function normalizeBody(body: unknown): string {
  if (typeof body !== "string") {
    throw CopperError.invalid("Journal entry text is required");
  }
  const normalized = body.replace(/\r\n?/g, "\n").replace(/\s+$/u, "");
  if (normalized.includes("\0"))
    throw CopperError.invalid("Journal entries cannot contain NUL characters");
  if (!normalized.trim()) {
    throw CopperError.invalid("Journal entry is empty");
  }
  if (Buffer.byteLength(normalized, "utf8") > MAX_JOURNAL_BODY_BYTES) {
    throw CopperError.invalid("Journal entry exceeds the 64 KiB limit");
  }
  return `${normalized}\n`;
}

function entryFrom(
  relative: string,
  source: string,
  hash: string,
): JournalEntry {
  // Entries are shown and changed with plain line endings.
  const parsed = parseFrontmatter(plainForm(source));
  const id = path.posix.basename(relative, ".md");
  const created =
    typeof parsed.values.created === "string"
      ? parsed.values.created
      : (journalIdDate(id)?.toISOString() ?? "");
  const counts = analyzeJournalBody(parsed.body);
  return {
    id,
    path: relative,
    body: parsed.body,
    created,
    updated:
      typeof parsed.values.updated === "string"
        ? parsed.values.updated
        : created,
    pinned: parsed.values.pinned === true,
    archived: isArchivedJournalPath(relative),
    tags: counts.tags,
    openTasks: counts.open,
    doneTasks: counts.done,
    hash,
  };
}

function readEntry(root: string, relative: string): JournalEntry {
  const [source, revision] = readFile(root, relative);
  return entryFrom(relative, source, revision.hash);
}

function serialize(values: Record<string, unknown>, body: string): string {
  const next = { ...values };
  if (next.pinned !== true) delete next.pinned;
  return writeFrontmatter(
    { raw: "frontmatter", body, values: next } satisfies Frontmatter,
    "",
  );
}

function reindex(root: string, dbPath: string, ...paths: string[]): void {
  for (const relative of paths) indexFilePath(dbPath, root, relative);
}

export function listJournalEntries(
  dbPath: string,
  options: { includeArchived?: boolean } = {},
): JournalEntry[] {
  const db = openIndex(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT e.path, e.id, e.created, e.updated, e.pinned, e.archived, e.open_tasks, e.done_tasks, e.body, f.content_hash AS hash
         FROM journal_entries e
         LEFT JOIN files f ON f.path = e.path
         ${options.includeArchived ? "" : "WHERE e.archived = 0"}`,
      )
      .all() as Array<{
      path: string;
      id: string;
      created: string;
      updated: string;
      pinned: number;
      archived: number;
      open_tasks: number;
      done_tasks: number;
      body: string;
      hash: string | null;
    }>;
    const tagsByPath = new Map<string, string[]>();
    for (const row of db
      .prepare("SELECT path, tag FROM journal_tags")
      .all() as Array<{ path: string; tag: string }>) {
      // Existing indexes can predate the sidebar limits.
      if (!isJournalTagPath(row.tag)) continue;
      const list = tagsByPath.get(row.path) ?? [];
      list.push(row.tag);
      tagsByPath.set(row.path, list);
    }
    return rows.sort(compareJournalEntries).map((row) => {
      return {
        id: row.id,
        path: row.path,
        body: row.body,
        created: row.created,
        updated: row.updated,
        pinned: row.pinned === 1,
        archived: row.archived === 1,
        tags: tagsByPath.get(row.path) ?? [],
        openTasks: row.open_tasks,
        doneTasks: row.done_tasks,
        hash: row.hash ?? "",
      };
    });
  } finally {
    db.close();
  }
}

export interface JournalProblem {
  path: string;
  reason: string;
}

/**
 * Markdown files in Journal storage that are not readable entries, with the
 * reason, so they are reported instead of silently missing from the timeline.
 */
export function listJournalProblems(
  root: string,
  dbPath: string,
): JournalProblem[] {
  const db = openIndex(dbPath);
  let paths: string[];
  let problems: JournalProblem[];
  try {
    problems = db
      .prepare("SELECT path,reason FROM journal_read_errors ORDER BY path")
      .all() as JournalProblem[];
    paths = (
      db
        .prepare(
          `SELECT path FROM files
           WHERE path GLOB '.copper/journal/*'
             AND path NOT IN (SELECT path FROM journal_entries)
           ORDER BY path`,
        )
        .all() as Array<{ path: string }>
    ).map((row) => row.path);
  } finally {
    db.close();
  }

  for (const relative of paths) {
    let reason: string;
    try {
      const [source] = readFile(root, relative);
      const parsed = parseFrontmatter(source);
      if (!isJournalSourcePath(relative))
        reason =
          "The file name is not an entry id like 20261220-094201-a1b2.md.";
      else if (parsed.values.type !== JOURNAL_TYPE)
        reason = "The frontmatter does not say type: journal.";
      else continue;
    } catch (error) {
      if (error instanceof CopperError && error.code === "not_found") continue;
      reason = `The file could not be read: ${error instanceof Error ? error.message : String(error)}`;
    }
    problems.push({ path: relative, reason });
  }
  return problems;
}

export function createJournalEntry(
  root: string,
  dbPath: string,
  body: unknown,
  now = new Date(),
): JournalEntry {
  const text = normalizeBody(body);
  const stem = journalIdStem(now);
  let id = "";
  let relative = "";
  for (let attempt = 0; attempt < 16; attempt += 1) {
    id = `${stem}-${randomBytes(2).toString("hex")}`;
    relative = journalEntryPath(id, false);
    if (
      !fs.existsSync(resolveInVault(root, relative)) &&
      !fs.existsSync(resolveInVault(root, journalEntryPath(id, true)))
    )
      break;
    relative = "";
  }
  if (!relative) throw CopperError.io("Could not allocate a Journal entry id");
  const stamp = now.toISOString();
  const contents = serialize(
    { type: JOURNAL_TYPE, id, created: stamp, updated: stamp },
    text,
  );
  const absolute = resolveInVault(root, relative);
  atomicWrite(absolute, contents, () => {
    if (fs.existsSync(absolute)) {
      throw CopperError.invalid("Journal entry already exists");
    }
  });
  return committedEntry(root, dbPath, relative, contents);
}

// Only call after the file change has succeeded. An index or read-back
// failure must never send the user back through the filesystem operation.
function committedEntry(
  root: string,
  dbPath: string,
  relative: string,
  contents: string,
  previousPath?: string,
): JournalEntry {
  try {
    if (previousPath) removeIndexedPath(dbPath, previousPath);
    reindex(root, dbPath, relative);
    return readEntry(root, relative);
  } catch {
    const hash = createHash("sha256").update(contents).digest("hex");
    return { ...entryFrom(relative, contents, hash), indexPending: true };
  }
}

export function updateJournalEntry(
  root: string,
  dbPath: string,
  entryPath: string,
  input: UpdateJournalEntryInput,
  now = new Date(),
): JournalEntry {
  const relative = requireEntryPath(root, entryPath);
  const id = path.posix.basename(relative, ".md");
  if (!input.expectedHash)
    throw CopperError.invalid("Journal revision is required");
  const [source, revision] = readFile(root, relative);
  if (input.expectedHash !== revision.hash) {
    // The watcher may not have seen this revision yet.
    reindex(root, dbPath, relative);
    throw new CopperError(
      DOCUMENT_CONFLICT_CODE,
      "This entry changed on disk. Your text is kept; review the latest version before saving again.",
    );
  }
  const parsed = parseFrontmatter(source);
  const body =
    input.body === undefined ? parsed.body : normalizeBody(input.body);
  const values: Record<string, unknown> = {
    ...parsed.values,
    type: JOURNAL_TYPE,
    id,
    created:
      typeof parsed.values.created === "string"
        ? parsed.values.created
        : (journalIdDate(id) ?? now).toISOString(),
    pinned: input.pinned ?? parsed.values.pinned === true,
  };
  if (input.body !== undefined && body !== parsed.body) {
    values.updated = now.toISOString();
  }
  const next = serialize(values, body);
  if (next !== source) saveFile(root, relative, next, revision.hash);
  return committedEntry(root, dbPath, relative, next);
}

function moveEntry(
  root: string,
  dbPath: string,
  entryPath: string,
  archived: boolean,
  expectedHash?: string,
): JournalEntry {
  const from = requireEntryPath(root, entryPath);
  const to = counterpartPath(from, archived);
  if (from === to) return readEntry(root, from);
  const target = resolveInVault(root, to);
  if (fs.existsSync(target)) {
    throw CopperError.invalid(
      "Another copy of this entry already exists. Both files have been kept.",
    );
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const [contents, revision] = readFile(root, from);
  if (expectedHash !== undefined && revision.hash !== expectedHash)
    throw new CopperError(
      DOCUMENT_CONFLICT_CODE,
      "The entry changed during conversion. The newer version is still active.",
    );
  fs.renameSync(resolveInVault(root, from), target);
  return committedEntry(root, dbPath, to, contents, from);
}

export function archiveJournalEntry(
  root: string,
  dbPath: string,
  entryPath: string,
  expectedHash?: string,
): JournalEntry {
  return moveEntry(root, dbPath, entryPath, true, expectedHash);
}

export function restoreJournalEntry(
  root: string,
  dbPath: string,
  entryPath: string,
): JournalEntry {
  return moveEntry(root, dbPath, entryPath, false);
}

export async function deleteJournalEntry(
  root: string,
  dbPath: string,
  entryPath: string,
  trash: TrashBackend,
): Promise<{ indexPending: true } | null> {
  const relative = requireEntryPath(root, entryPath);
  await trash(resolveInVault(root, relative));
  try {
    removeIndexedPath(dbPath, relative);
    return null;
  } catch {
    return { indexPending: true };
  }
}
