/** Helpers for moving between Journal entries and Vault notes. */

const UNSAFE_NAME = /[\\/:*?"<>|#^[\]]/g;

function withoutControlCharacters(value: string) {
  return [...value].map((ch) => (ch.charCodeAt(0) < 32 ? " " : ch)).join("");
}

/** A unique note path at the Vault root named after the entry's first line. */
export function journalNotePath(title: string, existing: ReadonlySet<string>) {
  const cleaned =
    withoutControlCharacters(title)
      .replace(UNSAFE_NAME, " ")
      .replace(/\s+/g, " ")
      .replace(/^[.\s]+|[.\s]+$/g, "")
      .trim() || "Journal note";
  const base = Array.from(cleaned).slice(0, 80).join("").trimEnd();
  const taken = new Set([...existing].map((path) => path.toLowerCase()));
  // Native atomicWrite uses .<filename>.<36-character UUID>.copper-tmp.
  // Keep that component within 255 UTF-8 bytes, including any numeric suffix.
  const tempOverhead = 2 + 36 + ".copper-tmp".length;
  const budget = 255 - tempOverhead;
  const encoder = new TextEncoder();
  const buffer = new Uint8Array(budget);
  for (let number = 1; ; number++) {
    const suffix = number === 1 ? ".md" : ` ${number}.md`;
    // encodeInto stops before a partial code point and reports UTF-16 units.
    const { read } = encoder.encodeInto(
      base,
      buffer.subarray(0, budget - suffix.length),
    );
    const stem = base.slice(0, read).replace(/[.\s]+$/g, "") || "Journal note";
    const candidate = stem + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

function stem(path: string) {
  return (path.split("/").at(-1) ?? path).replace(/\.(md|markdown)$/i, "");
}

/**
 * Prefer exact Vault paths over suffix matches, then file names and titles.
 * For extensionless links, prefer .md over .markdown at the same priority.
 */
export function resolveNoteLink(
  notes: ReadonlyArray<{ path: string; title: string }>,
  rawTarget: string,
): string | undefined {
  const target = rawTarget.split("#")[0].trim().replaceAll("\\", "/");
  if (!target) return undefined;
  const lower = target.toLowerCase();
  const candidates = /\.(md|markdown)$/i.test(lower)
    ? [lower]
    : [`${lower}.md`, `${lower}.markdown`];
  const sorted = [...notes].sort((a, b) => a.path.localeCompare(b.path));
  for (const candidate of candidates) {
    const exact = sorted.find((note) => note.path.toLowerCase() === candidate);
    if (exact) return exact.path;
  }
  for (const candidate of candidates) {
    const suffix = sorted.find((note) =>
      note.path.toLowerCase().endsWith(`/${candidate}`),
    );
    if (suffix) return suffix.path;
  }
  return (
    sorted.find((note) => stem(note.path).toLowerCase() === lower) ??
    sorted.find((note) => note.title.toLowerCase() === lower)
  )?.path;
}

/**
 * Every Markdown note in the Vault for link lookups. The indexed note list is
 * capped (most recent 500), so paths come from the complete file tree and
 * titles from the index where it has them.
 */
export function journalLinkableNotes(
  treePaths: readonly string[],
  indexed: ReadonlyArray<{ path: string; title: string }>,
): Array<{ path: string; title: string }> {
  const titles = new Map(indexed.map((note) => [note.path, note.title]));
  const notes = treePaths
    .filter((path) => /\.(md|markdown)$/i.test(path))
    .map((path) => ({ path, title: titles.get(path) ?? stem(path) }));
  const known = new Set(notes.map((note) => note.path));
  for (const note of indexed) if (!known.has(note.path)) notes.push(note);
  return notes;
}
