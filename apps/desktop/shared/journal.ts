import { GFM, parser } from "@lezer/markdown";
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

/** Compare instants across offsets without changing the original frontmatter. */
export function compareJournalEntries(
  a: { created: string; id: string },
  b: { created: string; id: string },
) {
  const left = Date.parse(a.created);
  const right = Date.parse(b.created);
  if (Number.isNaN(left) !== Number.isNaN(right))
    return Number.isNaN(left) ? 1 : -1;
  return right - left || b.id.localeCompare(a.id);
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

// Parse a wikilink as one token so its brackets cannot close an outer
// Markdown link label. Only scan up to the next bracket or line break.
export const journalParser = parser.configure([
  GFM,
  {
    defineNodes: ["WikiLink"],
    parseInline: [
      {
        name: "WikiLink",
        before: "Link",
        parse(context, char, start) {
          if (char !== 91 || context.slice(start, start + 2) !== "[[")
            return -1;
          let end = start + 2;
          while (end < context.end) {
            const next = context.text[end - context.offset];
            if (next === "[" || next === "]" || next === "\n" || next === "\r")
              break;
            end++;
          }
          if (end === start + 2 || context.slice(end, end + 2) !== "]]")
            return -1;
          return context.addElement(context.elt("WikiLink", start, end + 2));
        },
      },
    ],
  },
]);

export function isJournalCode(name: string) {
  return name === "InlineCode" || name === "FencedCode" || name === "CodeBlock";
}

export function isJournalHeading(name: string) {
  return name.startsWith("ATXHeading") || name.startsWith("SetextHeading");
}

// Bound both the stored navigation target and the number of sidebar rows
// one tag can create. Numeric parents (e.g. 2026/work) are valid targets.
const TAG_PATH = /^[\p{L}\p{N}_][\p{L}\p{N}_/-]{0,199}$/u;
export function isJournalTagPath(tag: string): boolean {
  return TAG_PATH.test(tag) && tag.split("/").length <= 16;
}

export function normalizeJournalTag(raw: string): string | undefined {
  if (!isJournalTagPath(raw)) return undefined;
  const tag = raw
    .toLowerCase()
    .replace(/\/{2,}/g, "/")
    .replace(/[/-]+$/g, "");
  if (!isJournalTagPath(tag) || /^\d+$/.test(tag)) return undefined;
  return tag;
}

function ignoresTag(node: ReturnType<typeof journalParser.parse>["topNode"]) {
  for (
    let current: typeof node | null = node;
    current;
    current = current.parent
  ) {
    const { name } = current;
    if (
      isJournalCode(name) ||
      isJournalHeading(name) ||
      name === "URL" ||
      name === "LinkTitle" ||
      name === "LinkLabel" ||
      name === "LinkReference"
    )
      return true;
  }
  return false;
}

/**
 * Inline tags in an entry. `#tag` and `#parent/child` count; Markdown headings,
 * pure numbers such as `#42`, and code do not.
 */
export function analyzeJournalBody(body: string) {
  const tags = new Set<string>();
  let open = 0;
  let done = 0;
  if (!body.includes("#") && !body.includes("["))
    return { tags: [], open, done };
  const tree = journalParser.parse(body);
  tree.iterate({
    enter(node) {
      if (node.name === "TaskMarker") {
        if (body[node.from + 1] === " ") open++;
        else done++;
      }
    },
  });
  for (const match of body.matchAll(TAG_PATTERN)) {
    const offset = match.index + match[1].length;
    if (ignoresTag(tree.resolveInner(offset, 1))) continue;
    const tag = normalizeJournalTag(match[2]);
    if (tag) tags.add(tag);
  }
  return { tags: [...tags], open, done };
}

export function extractJournalTags(body: string) {
  return analyzeJournalBody(body).tags;
}

/** Parent tags implied by nested tags: `a/b/c` yields `a`, `a/b`, `a/b/c`. */
export function expandJournalTag(tag: string): string[] {
  // Older indexes can still contain paths above the current limits.
  if (!isJournalTagPath(tag)) return [];
  const paths: string[] = [];
  for (
    let slash = tag.indexOf("/");
    slash >= 0;
    slash = tag.indexOf("/", slash + 1)
  )
    paths.push(tag.slice(0, slash));
  paths.push(tag);
  return paths;
}

export function journalTagMatches(tags: readonly string[], filter: string) {
  return tags.some((tag) => tag === filter || tag.startsWith(`${filter}/`));
}

export function journalChecklistCounts(body: string) {
  const { open, done } = analyzeJournalBody(body);
  return { open, done };
}

/** Change only the marker that the Markdown renderer made interactive. */
export function toggleJournalChecklistLine(body: string, line: number): string {
  if (!Number.isInteger(line) || line < 0) return body;
  let start = 0;
  for (let i = 0; i < line; i++) {
    start = body.indexOf("\n", start) + 1;
    if (!start) return body;
  }
  const end = body.indexOf("\n", start);
  let marker = -1;
  journalParser.parse(body).iterate({
    from: start,
    to: end < 0 ? body.length : end,
    enter(node) {
      if (node.name === "TaskMarker" && node.from >= start)
        marker = node.from + 1;
    },
  });
  if (marker < 0) return body;
  return (
    body.slice(0, marker) +
    (body[marker] === " " ? "x" : " ") +
    body.slice(marker + 1)
  );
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
  const characters = Array.from(line);
  return characters.length > 80
    ? `${characters.slice(0, 77).join("").trimEnd()}...`
    : line;
}
