import type { JournalEntry } from "@/lib/copper/journal";
import {
  parsePreviewFrontmatter,
  writePreviewMarkdown,
} from "@/preview/preview-markdown";
import {
  analyzeJournalBody,
  compareJournalEntries,
  isArchivedJournalPath,
  isJournalSourcePath,
  JOURNAL_TYPE,
  journalEntryPath,
  journalIdStem,
  MAX_JOURNAL_BODY_BYTES,
} from "../../shared/journal";

export const PREVIEW_JOURNAL_UNHANDLED = Symbol("preview-journal-unhandled");

function hashOf(content: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < content.length; index += 1) {
    hash ^= content.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function previewError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

function entryAt(files: Map<string, string>, path: string): JournalEntry {
  const parsed = parsePreviewFrontmatter(files, path);
  const id = path.split("/").at(-1)?.replace(/\.md$/, "") ?? "";
  const created = String(parsed.values.created ?? "");
  const counts = analyzeJournalBody(parsed.body);
  return {
    id,
    path,
    body: parsed.body,
    created,
    updated: String(parsed.values.updated ?? created),
    pinned: String(parsed.values.pinned) === "true",
    archived: isArchivedJournalPath(path),
    tags: counts.tags,
    openTasks: counts.open,
    doneTasks: counts.done,
    hash: hashOf(files.get(path) ?? ""),
  };
}

function locate(files: Map<string, string>, path: unknown) {
  if (typeof path !== "string" || !isJournalSourcePath(path))
    throw previewError("invalid", "Not a Journal entry file");
  if (!files.has(path))
    throw previewError("not_found", "Journal entry no longer exists");
  return path;
}

function normalizeBody(body: unknown) {
  const text = String(body ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\s+$/u, "");
  if (text.includes("\0"))
    throw previewError(
      "invalid",
      "Journal entries cannot contain NUL characters",
    );
  if (!text.trim()) throw previewError("invalid", "Journal entry is empty");
  if (new TextEncoder().encode(text).length > MAX_JOURNAL_BODY_BYTES)
    throw previewError("invalid", "Journal entry exceeds the 64 KiB limit");
  return `${text}\n`;
}

function write(
  files: Map<string, string>,
  path: string,
  values: Record<string, unknown>,
  body: string,
) {
  const next = { ...values };
  if (next.pinned !== true) delete next.pinned;
  writePreviewMarkdown(files, path, next, body);
}

function create(files: Map<string, string>, body: string, now: Date) {
  let id = "";
  do {
    id = `${journalIdStem(now)}-${Math.floor(Math.random() * 0x10000)
      .toString(16)
      .padStart(4, "0")}`;
  } while (
    files.has(journalEntryPath(id, false)) ||
    files.has(journalEntryPath(id, true))
  );
  const path = journalEntryPath(id, false);
  const stamp = now.toISOString();
  write(
    files,
    path,
    { type: JOURNAL_TYPE, id, created: stamp, updated: stamp },
    body,
  );
  return entryAt(files, path);
}

/** Demo entries spread over recent weeks so the heatmap and views have data. */
export function seedPreviewJournal(
  files: Map<string, string>,
  now = new Date(),
) {
  const samples: Array<[number, number, string, boolean?]> = [
    [
      0,
      9,
      "Weekly focus for #copper:\n- [x] Ship the standalone viewer\n- [ ] Draft the Journal spec\n- [ ] Check heatmap performance on a large vault",
      true,
    ],
    [
      0,
      11,
      "Quick capture should never ask where to save. It lands in today’s entries and the index picks it up. #copper/ux #idea",
    ],
    [
      1,
      20,
      "Read *Local-first software* again. Pull the key ideas into [[Copper]]. #reading",
    ],
    [
      1,
      16,
      "Groceries #home\n- [x] Oat milk\n- [ ] Coffee beans\n- [ ] Lemons",
    ],
    [
      2,
      18,
      "Idea: promote a Journal entry to a full note when it grows past a few paragraphs. #idea #copper",
    ],
    [
      3,
      10,
      "Standup: notarization fixed after updating the command line tools. #work",
    ],
    [5, 8, "Morning pages. Slept well, clear head. #personal"],
    [8, 14, "Sketched the board layout on paper. #copper/ux"],
  ];
  for (const [daysAgo, hour, body, pinned] of samples) {
    const at = new Date(now);
    at.setDate(at.getDate() - daysAgo);
    at.setHours(hour, 12, 0, 0);
    const entry = create(files, `${body}\n`, at);
    if (pinned) {
      const parsed = parsePreviewFrontmatter(files, entry.path);
      write(files, entry.path, { ...parsed.values, pinned: true }, parsed.body);
    }
  }
  for (let daysAgo = 10; daysAgo < 112; daysAgo += 1) {
    if ((daysAgo * 7) % 5 > 1) continue;
    const at = new Date(now);
    at.setDate(at.getDate() - daysAgo);
    at.setHours(9 + (daysAgo % 8), 0, 0, 0);
    create(files, `Daily note ${daysAgo} days ago. #log\n`, at);
  }
}

export function dispatchPreviewJournal(
  command: string,
  payload: Record<string, unknown>,
  files: Map<string, string>,
): unknown {
  switch (command) {
    case "list_journal_entries":
      return [...files.keys()]
        .filter(isJournalSourcePath)
        .map((path) => entryAt(files, path))
        .filter((entry) => payload.includeArchived === true || !entry.archived)
        .sort(compareJournalEntries);
    case "list_journal_problems":
      return [];
    case "create_journal_entry":
      return create(files, normalizeBody(payload.body), new Date());
    case "update_journal_entry": {
      const path = locate(files, payload.path);
      if (!payload.expectedHash)
        throw previewError("invalid", "Journal revision is required");
      if (payload.expectedHash !== hashOf(files.get(path) ?? ""))
        throw previewError(
          "conflict",
          "This entry changed on disk. Your text is kept; review the latest version before saving again.",
        );
      const parsed = parsePreviewFrontmatter(files, path);
      const body =
        typeof payload.body === "string"
          ? normalizeBody(payload.body)
          : parsed.body;
      const values: Record<string, unknown> = {
        ...parsed.values,
        pinned:
          typeof payload.pinned === "boolean"
            ? payload.pinned
            : String(parsed.values.pinned) === "true",
      };
      if (typeof payload.body === "string" && body !== parsed.body)
        values.updated = new Date().toISOString();
      write(files, path, values, body);
      return entryAt(files, path);
    }
    case "archive_journal_entry":
    case "restore_journal_entry": {
      const from = locate(files, payload.path);
      if (
        typeof payload.expectedHash === "string" &&
        hashOf(files.get(from) ?? "") !== payload.expectedHash
      )
        throw previewError(
          "conflict",
          "The entry changed during conversion. The newer version is still active.",
        );
      const to =
        command === "archive_journal_entry"
          ? from.replace("/entries/", "/archive/")
          : from.replace("/archive/", "/entries/");
      if (to !== from && files.has(to))
        throw previewError(
          "invalid",
          "Another copy of this entry already exists. Both files have been kept.",
        );
      if (from !== to) {
        files.set(to, files.get(from) ?? "");
        files.delete(from);
      }
      return entryAt(files, to);
    }
    case "delete_journal_entry":
      files.delete(locate(files, payload.path));
      return null;
    default:
      return PREVIEW_JOURNAL_UNHANDLED;
  }
}
