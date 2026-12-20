import { COPPER_DIR } from "./task-paths";

export const JOURNAL_DIR = `${COPPER_DIR}/journal`;
export const JOURNAL_ENTRIES_DIR = `${JOURNAL_DIR}/entries`;
export const JOURNAL_ARCHIVE_DIR = `${JOURNAL_DIR}/archive`;
export const JOURNAL_TYPE = "journal";
export const MAX_JOURNAL_BODY_BYTES = 64 * 1024;

/** `YYYYMMDD-HHMMSS-xxxx`, allocated by the main process only. */
export const JOURNAL_ID_PATTERN = /^\d{8}-\d{6}-[0-9a-f]{4}$/;

const SOURCE_PATTERN =
  /^\.copper\/journal\/(entries|archive)\/(\d{4})\/(\d{2})\/(\d{8}-\d{6}-[0-9a-f]{4})\.md$/;
/** Any Markdown file in a Journal month folder, valid entry or not. */
const STORAGE_FILE_PATTERN =
  /^\.copper\/journal\/(entries|archive)\/\d{4}\/\d{2}\/[^/.][^/]*\.(md|markdown)$/i;
const DIRECTORY_PATTERN =
  /^\.copper\/journal(?:\/(?:entries|archive)(?:\/\d{4}(?:\/\d{2})?)?)?$/;

export function isJournalId(value: unknown): value is string {
  return typeof value === "string" && JOURNAL_ID_PATTERN.test(value);
}

export function isJournalSourcePath(value: string): boolean {
  return SOURCE_PATTERN.test(value);
}

/**
 * Files Copper indexes and watches in Journal storage. Includes files that are
 * not valid entries so they can be reported instead of silently ignored.
 */
export function isJournalStorageFile(value: string): boolean {
  return STORAGE_FILE_PATTERN.test(value);
}

export function isJournalStorageDirectory(value: string): boolean {
  return DIRECTORY_PATTERN.test(value);
}

export function isArchivedJournalPath(value: string): boolean {
  return value.startsWith(`${JOURNAL_ARCHIVE_DIR}/`);
}

/** Relative Vault path for an entry id; the id encodes its year and month. */
export function journalEntryPath(id: string, archived: boolean): string {
  if (!isJournalId(id)) throw new Error("Invalid Journal entry id");
  const root = archived ? JOURNAL_ARCHIVE_DIR : JOURNAL_ENTRIES_DIR;
  return `${root}/${id.slice(0, 4)}/${id.slice(4, 6)}/${id}.md`;
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

/** The local capture time encoded in an entry id, or undefined. */
export function journalIdDate(id: string): Date | undefined {
  const match = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(id);
  if (!match) return undefined;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day, hour, minute, second);
  return Number.isNaN(date.getTime()) || date.getMonth() !== month - 1
    ? undefined
    : date;
}

/** Local-time id stem, e.g. `20261220-094201`. */
export function journalIdStem(date: Date): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

const TAG_PATTERN = /(^|[\s([{])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gu;

/** Removes fenced blocks and inline code so tags inside code are ignored. */
function proseLines(body: string): string[] {
  const lines: string[] = [];
  let fenced = false;
  for (const line of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    lines.push(line.replace(/`[^`]*`/g, " "));
  }
  return lines;
}

export function normalizeJournalTag(raw: string): string | undefined {
  const tag = raw
    .toLowerCase()
    .replace(/\/{2,}/g, "/")
    .replace(/[/-]+$/g, "");
  if (!tag || /^\d+$/.test(tag)) return undefined;
  return tag;
}

/**
 * Inline tags in an entry. `#tag` and `#parent/child` count; Markdown headings,
 * pure numbers such as `#42`, and code do not.
 */
export function extractJournalTags(body: string): string[] {
  const tags = new Set<string>();
  for (const line of proseLines(body)) {
    if (/^\s{0,3}#{1,6}\s/.test(line)) continue;
    for (const match of line.matchAll(TAG_PATTERN)) {
      const tag = normalizeJournalTag(match[2]);
      if (tag) tags.add(tag);
    }
  }
  return [...tags];
}

/** Parent tags implied by nested tags: `a/b/c` yields `a`, `a/b`, `a/b/c`. */
export function expandJournalTag(tag: string): string[] {
  const parts = tag.split("/");
  return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
}

export function journalTagMatches(tags: readonly string[], filter: string) {
  return tags.some((tag) => tag === filter || tag.startsWith(`${filter}/`));
}

/**
 * A checklist item, including ones in numbered lists (`1. [ ]`) and quotes
 * (`> - [ ]`), matching what the Markdown renderer shows as a checkbox.
 */
const CHECKLIST_PATTERN =
  /^(\s*(?:>\s?)*\s*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX])(\]\s)/;

export function journalChecklistCounts(body: string): {
  open: number;
  done: number;
} {
  let open = 0;
  let done = 0;
  let fenced = false;
  for (const line of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) continue;
    const match = CHECKLIST_PATTERN.exec(line);
    if (!match) continue;
    if (match[2] === " ") open += 1;
    else done += 1;
  }
  return { open, done };
}

/** Toggles the checklist marker on one zero-based line; other lines are untouched. */
export function toggleJournalChecklistLine(body: string, line: number): string {
  const lines = body.split("\n");
  const current = lines[line];
  const match = current === undefined ? null : CHECKLIST_PATTERN.exec(current);
  if (!match || current === undefined) return body;
  const next = match[2] === " " ? "x" : " ";
  lines[line] =
    `${match[1]}${next}${match[3]}${current.slice(match[0].length)}`;
  return lines.join("\n");
}

/** Plain-text first line, used for issue titles and note names. */
export function journalEntryTitle(body: string, fallback = "Journal entry") {
  const line = body
    .split("\n")
    .map((value) =>
      value
        .replace(/^\s*(#{1,6}\s+|[-*+]\s+(\[[ xX]\]\s+)?|>\s*|\d+\.\s+)/, "")
        .replace(/[*_`~]/g, "")
        .replace(
          /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
          (_, target: string, alias?: string) => alias ?? target,
        )
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .trim(),
    )
    .find((value) => value.length > 0);
  if (!line) return fallback;
  return line.length > 80 ? `${line.slice(0, 77).trimEnd()}...` : line;
}
