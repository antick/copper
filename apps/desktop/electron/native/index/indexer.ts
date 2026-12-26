import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import {
  analyzeJournalBody,
  isArchivedJournalPath,
  isJournalId,
  isJournalSourcePath,
  isJournalStorageFile,
  JOURNAL_DIR,
  JOURNAL_TYPE,
  journalIdDate,
} from "../../../shared/journal";
import { fenceTracker, maskInlineCode } from "../../../shared/markdown-code";
import { mapLinkBlocks } from "../../../shared/note-links";
import { findTodos } from "../../../shared/note-todos";
import { findBoards } from "../../../shared/task-board";
import { ARCHIVE_DIR, COPPER_DIR } from "../../../shared/task-paths";
import { MAX_SUPPORTED_FILE_SIZE } from "../constants";
import { CopperError } from "../errors";
import { validateTextBytes } from "../files/classification";
import { parseFrontmatter } from "../markdown/frontmatter";
import { parseWikiLink } from "../markdown/links";
import { firstImage } from "../note-image";
import { isInsideRoot, resolveInVault, toPosix } from "../path";
import { migrateTaskStorage } from "../tasks/storage";
import { fallbackTaskId } from "../tasks/task-identity";
import { isIndexBusy, openIndex } from "./db";
import {
  isMarkdownPath,
  shouldIndexEntry,
  shouldIndexFile,
} from "./eligibility";

function openRecovering(dbPath: string): Database.Database {
  try {
    return openIndex(dbPath);
  } catch (error) {
    if (isIndexBusy(error)) throw error;
    try {
      fs.unlinkSync(dbPath);
    } catch {
      // ignore
    }
    return openIndex(dbPath);
  }
}

function actualVaultPath(
  vaultRoot: string,
  absolute: string,
): { absolute: string; relative: string } {
  const canonicalRoot = fs.realpathSync.native(vaultRoot);
  const canonicalAbsolute = fs.realpathSync.native(absolute);
  if (!isInsideRoot(canonicalRoot, canonicalAbsolute)) {
    throw CopperError.pathEscape("Path is outside the active Vault");
  }
  return {
    absolute: canonicalAbsolute,
    relative: toPosix(path.relative(canonicalRoot, canonicalAbsolute)),
  };
}

function mtimeNs(meta: fs.Stats): number {
  return Math.trunc(meta.mtimeMs * 1_000_000);
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .split("")
    .map((ch) => (/[a-z0-9]/.test(ch) ? ch : "-"))
    .join("");
}

function* extractWikiLinks(line: string) {
  let cursor = 0;
  while (cursor < line.length) {
    const index = line.indexOf("[[", cursor);
    if (index < 0) return;
    const end = line.indexOf("]]", index + 2);
    if (end < 0) return;
    yield { index, raw: line.slice(index + 2, end) };
    cursor = end + 2;
  }
}

function extractTags(line: string): string[] {
  return line
    .split(/\s+/)
    .filter(
      (part) =>
        part.startsWith("#") && part.length > 1 && !part.startsWith("##"),
    )
    .map((part) => part.replace(/[^a-zA-Z0-9_-]/g, ""))
    .filter(Boolean);
}

const isCopperPath = (relative: string) =>
  relative.startsWith(`${COPPER_DIR}/`) ||
  relative.startsWith(`${ARCHIVE_DIR}/${COPPER_DIR}/`);

function deletePath(db: Database.Database, relative: string): void {
  db.prepare("DELETE FROM journal_read_errors WHERE path = ?").run(relative);
  db.prepare("DELETE FROM files WHERE path = ?").run(relative);
  db.prepare("DELETE FROM headings WHERE file_path = ?").run(relative);
  db.prepare("DELETE FROM links WHERE source_path = ?").run(relative);
  db.prepare("DELETE FROM tags WHERE file_path = ?").run(relative);
  db.prepare("DELETE FROM note_todos WHERE path = ?").run(relative);
  db.prepare("DELETE FROM fts_notes WHERE path = ?").run(relative);
  db.prepare("DELETE FROM tasks WHERE path = ?").run(relative);
  db.prepare("DELETE FROM task_labels WHERE path = ?").run(relative);
  db.prepare("DELETE FROM journal_entries WHERE path = ?").run(relative);
  db.prepare("DELETE FROM journal_tags WHERE path = ?").run(relative);
}

function handleFileError(
  db: Database.Database,
  relative: string,
  error: unknown,
) {
  if (!isJournalStorageFile(relative)) throw error;
  const code = (error as NodeJS.ErrnoException).code;
  let reason: string;
  if (error instanceof CopperError && error.code === "invalid") {
    reason = error.message;
  } else if (code && ["EACCES", "EPERM", "EIO", "ENOENT"].includes(code)) {
    reason = `Could not read the file (${code}).`;
  } else {
    throw error;
  }
  deletePath(db, relative);
  if (code !== "ENOENT")
    db.prepare(
      "INSERT INTO journal_read_errors (path,reason) VALUES (?,?)",
    ).run(relative, reason);
}

function writeFileIndex(
  db: Database.Database,
  vaultRoot: string,
  absolute: string,
  relative: string,
): void {
  let meta: fs.Stats;
  let source: string;
  try {
    meta = fs.statSync(absolute);
    if (isJournalStorageFile(relative)) {
      // Match readFile before indexing. Decoding as UTF-8 first would silently
      // replace invalid bytes and expose an entry that cannot be edited.
      if (meta.size > MAX_SUPPORTED_FILE_SIZE)
        throw CopperError.invalid(
          "File exceeds the 25 MiB supported-file limit",
        );
      source = validateTextBytes(fs.readFileSync(absolute));
    } else {
      source = fs.readFileSync(absolute, "utf8");
    }
  } catch (error) {
    handleFileError(db, relative, error);
    return;
  }
  const hash = crypto.createHash("sha256").update(source).digest("hex");
  let parsed: ReturnType<typeof parseFrontmatter>;
  try {
    parsed = parseFrontmatter(source);
  } catch {
    parsed = { raw: "", body: source, values: {} };
  }
  // YAML aliases can form cycles that JSON cannot represent. Isolate
  // that entry before replacing its index rows in the Vault transaction.
  let frontmatterJson: string;
  try {
    frontmatterJson = JSON.stringify(parsed.values);
  } catch (error) {
    if (!isJournalStorageFile(relative)) throw error;
    handleFileError(
      db,
      relative,
      CopperError.invalid(
        "Journal frontmatter cannot be indexed. Check for circular YAML aliases.",
      ),
    );
    return;
  }
  const titleFromFm = parsed.values.title;
  const inTitleFence = fenceTracker();
  const titleLine = parsed.body
    .split("\n")
    .find((line) => !inTitleFence(line) && line.startsWith("# "));
  const title =
    (typeof titleFromFm === "string" && titleFromFm) ||
    titleLine?.replace(/^#\s+/, "") ||
    path.parse(relative).name;
  const parent = toPosix(path.posix.dirname(toPosix(relative)));
  const now = Math.floor(Date.now() / 1000);
  deletePath(db, relative);
  db.prepare(
    `INSERT INTO files (path, parent_path, name, extension, size_bytes, mtime_ns, content_hash, title, frontmatter_json, image, indexed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    relative,
    parent === "." ? "" : parent,
    path.basename(relative),
    path.extname(relative).slice(1) || null,
    meta.size,
    mtimeNs(meta),
    hash,
    title,
    frontmatterJson,
    isCopperPath(relative)
      ? null
      : firstImage(vaultRoot, relative, parsed.body),
    now,
  );
  db.prepare("INSERT INTO fts_notes (path, title, body) VALUES (?, ?, ?)").run(
    relative,
    title,
    parsed.body,
  );
  const inFence = fenceTracker();
  let section = "";
  const bodyStart = source.length - parsed.body.length;
  let offset = 0;
  const lines = source.split("\n");
  // A code span may cross lines, but never Markdown blocks.
  const linkLines =
    source.includes("`") && source.includes("[[")
      ? mapLinkBlocks(source, maskInlineCode).split("\n")
      : lines;
  const boards = findBoards(lines);
  for (const [lineNo, line] of lines.entries()) {
    const code = inFence(line);
    // The columns of a task board are not sections a link can open.
    const column = boards.some(
      ({ start, end }) => start < lineNo && lineNo < end,
    );
    const inBody = offset >= bodyStart;
    offset += line.length + 1;
    const heading = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(line);
    if (heading && inBody && !code && !column) {
      const hashes = heading[1].length;
      const text = heading[2];
      if (text) {
        section = text;
        db.prepare(
          "INSERT INTO headings (file_path, level, text, slug, line) VALUES (?, ?, ?, ?, ?)",
        ).run(relative, hashes, text, slug(text), lineNo + 1);
      }
    }
    for (const match of extractWikiLinks(code ? "" : linkLines[lineNo])) {
      const [note, targetHeading] = parseWikiLink(match.raw);
      const start = Math.max(0, match.index - 90);
      db.prepare(
        "INSERT INTO links (source_path, target_raw, target_resolved_path,source_line,section,excerpt,target_heading) VALUES (?, ?, NULL, ?, ?, ?, ?)",
      ).run(
        relative,
        note,
        lineNo + 1,
        section,
        line.slice(start, start + 260).trimEnd(),
        targetHeading ?? "",
      );
    }
    for (const tag of extractTags(line)) {
      db.prepare("INSERT INTO tags (file_path, tag) VALUES (?, ?)").run(
        relative,
        tag,
      );
    }
  }
  const tags = parsed.values.tags;
  if (Array.isArray(tags)) {
    for (const tag of tags) {
      if (typeof tag === "string") {
        db.prepare("INSERT INTO tags (file_path, tag) VALUES (?, ?)").run(
          relative,
          tag,
        );
      }
    }
  }
  if (isJournalStorageFile(relative))
    upsertJournalRow(db, relative, parsed, meta.mtime);
  else upsertTaskRow(db, relative, parsed, title);
  // Issues and Journal entries keep their checkboxes to themselves.
  if (!isCopperPath(relative)) {
    const insertTodo = db.prepare(
      "INSERT INTO note_todos (path, line, raw) VALUES (?, ?, ?)",
    );
    for (const todo of findTodos(source))
      insertTodo.run(relative, todo.line, todo.raw);
  }
}

function upsertJournalRow(
  db: Database.Database,
  relative: string,
  parsed: ReturnType<typeof parseFrontmatter>,
  modified: Date,
): void {
  if (!isJournalSourcePath(relative) || parsed.values.type !== JOURNAL_TYPE) {
    return;
  }
  const id = path.posix.basename(relative, ".md");
  if (!isJournalId(id)) return;
  const created =
    typeof parsed.values.created === "string"
      ? parsed.values.created
      : (journalIdDate(id) ?? modified).toISOString();
  const updated =
    typeof parsed.values.updated === "string" ? parsed.values.updated : created;
  const analysis = analyzeJournalBody(parsed.body);
  db.prepare(
    `INSERT INTO journal_entries (path, id, created, updated, pinned, archived, open_tasks, done_tasks, body)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    relative,
    id,
    created,
    updated,
    parsed.values.pinned === true ? 1 : 0,
    isArchivedJournalPath(relative) ? 1 : 0,
    analysis.open,
    analysis.done,
    parsed.body,
  );
  const insertTag = db.prepare(
    "INSERT INTO journal_tags (path, tag) VALUES (?, ?)",
  );
  for (const tag of analysis.tags) insertTag.run(relative, tag);
}

function upsertTaskRow(
  db: Database.Database,
  relative: string,
  parsed: ReturnType<typeof parseFrontmatter>,
  title: string,
): void {
  const type = parsed.values.type;
  if (type !== "issue" && type !== "project") {
    return;
  }
  const id =
    typeof parsed.values.id === "string" && parsed.values.id.length > 0
      ? parsed.values.id
      : fallbackTaskId(relative, type);
  const status =
    typeof parsed.values.status === "string" ? parsed.values.status : null;
  const priority =
    typeof parsed.values.priority === "string" ? parsed.values.priority : null;
  const projectId =
    typeof parsed.values.project === "string" ? parsed.values.project : null;
  const due = typeof parsed.values.due === "string" ? parsed.values.due : null;
  const rank =
    typeof parsed.values.rank === "string" ? parsed.values.rank : null;
  const created =
    typeof parsed.values.created === "string" ? parsed.values.created : null;
  const updated =
    typeof parsed.values.updated === "string" ? parsed.values.updated : null;
  db.prepare(
    `INSERT INTO tasks (path, kind, id, status, priority, project_id, due, rank, title, created, updated)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    relative,
    type,
    id,
    status,
    priority,
    projectId,
    due,
    rank,
    title,
    created,
    updated,
  );
  const labels = parsed.values.labels;
  if (Array.isArray(labels)) {
    for (const label of labels) {
      if (typeof label === "string") {
        db.prepare("INSERT INTO task_labels (path, label) VALUES (?, ?)").run(
          relative,
          label,
        );
      }
    }
  }
}

/**
 * Resolves wiki-link targets with the same rules and precedence as a linear
 * scan of the files sorted by path (first matching file wins), but through
 * lookup tables built once, so a pass costs O(files + links) instead of
 * O(files x links).
 */
export function createLinkResolver(
  files: ReadonlyArray<{ path: string; title: string }>,
): (raw: string) => string | undefined {
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  const exact = new Map<string, number>();
  const suffix = new Map<string, number>();
  const stem = new Map<string, number>();
  const title = new Map<string, number>();
  const first = (map: Map<string, number>, key: string, index: number) => {
    if (!map.has(key)) map.set(key, index);
  };
  sorted.forEach((file, index) => {
    first(exact, file.path, index);
    for (let slash = file.path.indexOf("/"); slash >= 0; ) {
      first(suffix, file.path.slice(slash + 1), index);
      slash = file.path.indexOf("/", slash + 1);
    }
    first(stem, path.parse(file.path).name.toLowerCase(), index);
    first(title, file.title.toLowerCase(), index);
  });
  return (raw) => {
    const [note] = parseWikiLink(raw);
    const cleaned = note.trim().replaceAll("\\", "/");
    if (!cleaned) return undefined;
    const withMd =
      cleaned.endsWith(".md") || cleaned.endsWith(".markdown")
        ? cleaned
        : `${cleaned}.md`;
    const lower = cleaned.toLowerCase();
    const matches = [
      exact.get(cleaned),
      exact.get(withMd),
      suffix.get(withMd),
      stem.get(lower),
      title.get(lower),
    ].filter((index): index is number => index !== undefined);
    return matches.length ? sorted[Math.min(...matches)].path : undefined;
  };
}

function resolveLinks(db: Database.Database): void {
  const resolve = createLinkResolver(
    db
      .prepare("SELECT path, title FROM files WHERE path NOT GLOB ?")
      .all(`${JOURNAL_DIR}/*`) as Array<{
      path: string;
      title: string;
    }>,
  );
  const links = db
    .prepare(
      "SELECT rowid as id, target_raw as targetRaw, target_resolved_path as resolvedPath FROM links",
    )
    .all() as Array<{
    id: number;
    targetRaw: string;
    resolvedPath: string | null;
  }>;
  const update = db.prepare(
    "UPDATE links SET target_resolved_path = ? WHERE rowid = ?",
  );
  for (const link of links) {
    const resolved = resolve(link.targetRaw) ?? null;
    if (resolved !== link.resolvedPath) {
      update.run(resolved, link.id);
    }
  }
}

function indexDir(
  db: Database.Database,
  root: string,
  dir: string,
  existing: Map<string, { mtime: number; size: number }>,
  seen: Set<string>,
): number {
  let indexed = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const name = entry.name;
    const relative = toPosix(path.relative(root, path.join(dir, name)));
    if (!shouldIndexEntry(relative, name, entry.isDirectory())) {
      continue;
    }
    const absolute = path.join(dir, name);
    if (entry.isDirectory()) {
      indexed += indexDir(db, root, absolute, existing, seen);
      continue;
    }
    if (!entry.isFile() || !isMarkdownPath(absolute)) {
      continue;
    }
    seen.add(relative);
    const prior = existing.get(relative);
    if (prior) {
      try {
        const meta = fs.statSync(absolute);
        if (prior.mtime === mtimeNs(meta) && prior.size === meta.size) {
          // Permission changes do not update the modification time.
          if (isJournalStorageFile(relative))
            fs.accessSync(absolute, fs.constants.R_OK);
          continue;
        }
      } catch (error) {
        handleFileError(db, relative, error);
        continue;
      }
    }
    writeFileIndex(db, root, absolute, relative);
    indexed += 1;
  }
  return indexed;
}

export function indexVault(dbPath: string, vaultRoot: string): number {
  migrateTaskStorage(vaultRoot);
  return refreshVaultIndex(dbPath, vaultRoot);
}

/** Reconcile the index without migrating any Vault files during a preview. */
export function refreshVaultIndex(dbPath: string, vaultRoot: string): number {
  const db = openRecovering(dbPath);
  try {
    const run = db.transaction(() => {
      const existing = new Map<string, { mtime: number; size: number }>();
      for (const row of db
        .prepare("SELECT path, mtime_ns, size_bytes FROM files")
        .all() as Array<{
        path: string;
        mtime_ns: number;
        size_bytes: number;
      }>) {
        existing.set(row.path, { mtime: row.mtime_ns, size: row.size_bytes });
      }
      // Error rows have no file metadata, so retry them on every scan.
      const failures = db
        .prepare("SELECT path FROM journal_read_errors")
        .all() as { path: string }[];
      const seen = new Set<string>();
      const indexed = indexDir(db, vaultRoot, vaultRoot, existing, seen);
      for (const { path } of failures)
        if (!seen.has(path)) deletePath(db, path);
      for (const filePath of existing.keys()) {
        if (!seen.has(filePath)) {
          deletePath(db, filePath);
        }
      }
      resolveLinks(db);
      return indexed;
    });
    // Asking for the write lock first avoids a clash with another process.
    return run.immediate();
  } finally {
    db.close();
  }
}

export function rebuildIndex(dbPath: string, vaultRoot: string): number {
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
  return indexVault(dbPath, vaultRoot);
}

export function indexFilePath(
  dbPath: string,
  vaultRoot: string,
  relative: string,
): void {
  const db = openRecovering(dbPath);
  try {
    db.transaction(() => {
      let actual: ReturnType<typeof actualVaultPath> | undefined;
      try {
        const absolute = resolveInVault(vaultRoot, relative);
        if (fs.statSync(absolute, { throwIfNoEntry: false })?.isFile())
          actual = actualVaultPath(vaultRoot, absolute);
      } catch (error) {
        handleFileError(db, relative, error);
        resolveLinks(db);
        return;
      }
      if (actual) {
        const requested = toPosix(relative);
        if (actual.relative !== requested) {
          deletePath(db, requested);
        }
        if (
          isMarkdownPath(actual.absolute) &&
          shouldIndexFile(actual.relative)
        ) {
          writeFileIndex(db, vaultRoot, actual.absolute, actual.relative);
        } else {
          deletePath(db, actual.relative);
        }
      } else {
        deletePath(db, relative);
      }
      resolveLinks(db);
    }).immediate();
  } finally {
    db.close();
  }
}

/**
 * Indexes a file that was just saved, or moved from `previous`. An error here would report the save as
 * failed, so it is dropped: the file watcher or the next scan finds the file.
 */
export function indexSavedFile(
  dbPath: string,
  vaultRoot: string,
  relative: string,
  previous?: string,
): void {
  try {
    if (previous) removeIndexedPath(dbPath, previous);
    indexFilePath(dbPath, vaultRoot, relative);
  } catch {
    // Usually another process, such as the command line, is writing.
  }
}

export function removeIndexedPath(dbPath: string, relative: string): void {
  const db = openRecovering(dbPath);
  try {
    db.transaction(() => {
      deletePath(db, relative);
      resolveLinks(db);
    }).immediate();
  } finally {
    db.close();
  }
}
