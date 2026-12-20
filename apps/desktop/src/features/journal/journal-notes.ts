/** Helpers for moving between Journal entries and Vault notes. */

const UNSAFE_NAME = /[\\/:*?"<>|#^[\]]/g;

function withoutControlCharacters(value: string) {
  return [...value].map((ch) => (ch.charCodeAt(0) < 32 ? " " : ch)).join("");
}

/** A unique note path at the Vault root named after the entry's first line. */
export function journalNotePath(title: string, existing: ReadonlySet<string>) {
  const base =
    withoutControlCharacters(title)
      .replace(UNSAFE_NAME, " ")
      .replace(/\s+/g, " ")
      .replace(/^[.\s]+|[.\s]+$/g, "")
      .slice(0, 80)
      .trim() || "Journal note";
  const taken = new Set([...existing].map((path) => path.toLowerCase()));
  let candidate = `${base}.md`;
  let suffix = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `${base} ${suffix}.md`;
    suffix += 1;
  }
  return candidate;
}

function stem(path: string) {
  return (path.split("/").at(-1) ?? path).replace(/\.(md|markdown)$/i, "");
}

/**
 * Resolves `[[target]]` like the index does: exact path, path without the
 * extension, file name, then title, ignoring case and any `#heading` suffix.
 */
export function resolveNoteLink(
  notes: ReadonlyArray<{ path: string; title: string }>,
  rawTarget: string,
): string | undefined {
  const target = rawTarget.split("#")[0].trim().replaceAll("\\", "/");
  if (!target) return undefined;
  const lower = target.toLowerCase();
  const withExtension = /\.(md|markdown)$/i.test(lower) ? lower : `${lower}.md`;
  const sorted = [...notes].sort((a, b) => a.path.localeCompare(b.path));
  return (
    sorted.find((note) => note.path.toLowerCase() === withExtension) ??
    sorted.find((note) =>
      note.path.toLowerCase().endsWith(`/${withExtension}`),
    ) ??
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
