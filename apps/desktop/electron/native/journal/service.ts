import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DOCUMENT_CONFLICT_CODE } from "../../../shared/document-save";
import {
  extractJournalTags,
  isArchivedJournalPath,
  isJournalId,
  JOURNAL_TYPE,
  journalChecklistCounts,
  journalEntryPath,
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
import { resolveInVault } from "../path";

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
}

export interface UpdateJournalEntryInput {
  body?: string;
  pinned?: boolean;
  expectedHash?: string;
}

type TrashBackend = (absolute: string) => Promise<void>;

function requireId(id: string): string {
  if (!isJournalId(id)) throw CopperError.invalid("Invalid Journal entry id");
  return id;
}

function normalizeBody(body: unknown): string {
  if (typeof body !== "string") {
    throw CopperError.invalid("Journal entry text is required");
  }
  const normalized = body.replace(/\r\n?/g, "\n").replace(/\s+$/u, "");
  if (!normalized.trim()) {
    throw CopperError.invalid("Journal entry is empty");
  }
  if (Buffer.byteLength(normalized, "utf8") > MAX_JOURNAL_BODY_BYTES) {
    throw CopperError.invalid("Journal entry exceeds the 64 KiB limit");
  }
  return `${normalized}\n`;
}

/** Current location of an entry: active storage first, then the archive. */
function locate(root: string, id: string): string {
  for (const archived of [false, true]) {
    const relative = journalEntryPath(id, archived);
    if (fs.existsSync(resolveInVault(root, relative))) return relative;
  }
  throw CopperError.notFound("Journal entry no longer exists");
}

function entryFrom(
  relative: string,
  source: string,
  hash: string,
): JournalEntry {
  const parsed = parseFrontmatter(source);
  const id = path.posix.basename(relative, ".md");
  const created =
    typeof parsed.values.created === "string" ? parsed.values.created : "";
  const counts = journalChecklistCounts(parsed.body);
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
    tags: extractJournalTags(parsed.body),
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
        `SELECT e.path, e.id, e.created, e.updated, e.pinned, e.archived, e.body, f.content_hash AS hash
         FROM journal_entries e
         LEFT JOIN files f ON f.path = e.path
         ${options.includeArchived ? "" : "WHERE e.archived = 0"}
         ORDER BY e.created DESC, e.id DESC`,
      )
      .all() as Array<{
      path: string;
      id: string;
      created: string;
      updated: string;
      pinned: number;
      archived: number;
      body: string;
      hash: string | null;
    }>;
    const tagsByPath = new Map<string, string[]>();
    for (const row of db
      .prepare("SELECT path, tag FROM journal_tags")
      .all() as Array<{ path: string; tag: string }>) {
      const list = tagsByPath.get(row.path) ?? [];
      list.push(row.tag);
      tagsByPath.set(row.path, list);
    }
    return rows.map((row) => {
      const counts = journalChecklistCounts(row.body);
      return {
        id: row.id,
        path: row.path,
        body: row.body,
        created: row.created,
        updated: row.updated,
        pinned: row.pinned === 1,
        archived: row.archived === 1,
        tags: tagsByPath.get(row.path) ?? [],
        openTasks: counts.open,
        doneTasks: counts.done,
        hash: row.hash ?? "",
      };
    });
  } finally {
    db.close();
  }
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
  reindex(root, dbPath, relative);
  return readEntry(root, relative);
}

export function updateJournalEntry(
  root: string,
  dbPath: string,
  idInput: string,
  input: UpdateJournalEntryInput,
  now = new Date(),
): JournalEntry {
  const id = requireId(idInput);
  const relative = locate(root, id);
  const [source, revision] = readFile(root, relative);
  if (input.expectedHash !== undefined && input.expectedHash !== revision.hash)
    throw new CopperError(
      DOCUMENT_CONFLICT_CODE,
      "This entry changed on disk. Your text is kept; review the latest version before saving again.",
    );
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
        : now.toISOString(),
    pinned: input.pinned ?? parsed.values.pinned === true,
  };
  if (input.body !== undefined && body !== parsed.body) {
    values.updated = now.toISOString();
  }
  const next = serialize(values, body);
  if (next !== source) saveFile(root, relative, next, revision.hash);
  reindex(root, dbPath, relative);
  return readEntry(root, relative);
}

function moveEntry(
  root: string,
  dbPath: string,
  idInput: string,
  archived: boolean,
): JournalEntry {
  const id = requireId(idInput);
  const from = locate(root, id);
  const to = journalEntryPath(id, archived);
  if (from === to) return readEntry(root, from);
  const target = resolveInVault(root, to);
  if (fs.existsSync(target)) {
    throw CopperError.invalid(
      "Another copy of this entry already exists. Both files have been kept.",
    );
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.renameSync(resolveInVault(root, from), target);
  removeIndexedPath(dbPath, from);
  reindex(root, dbPath, to);
  return readEntry(root, to);
}

export function archiveJournalEntry(
  root: string,
  dbPath: string,
  id: string,
): JournalEntry {
  return moveEntry(root, dbPath, id, true);
}

export function restoreJournalEntry(
  root: string,
  dbPath: string,
  id: string,
): JournalEntry {
  return moveEntry(root, dbPath, id, false);
}

export async function deleteJournalEntry(
  root: string,
  dbPath: string,
  idInput: string,
  trash: TrashBackend,
): Promise<void> {
  const id = requireId(idInput);
  const relative = locate(root, id);
  await trash(resolveInVault(root, relative));
  removeIndexedPath(dbPath, relative);
}
