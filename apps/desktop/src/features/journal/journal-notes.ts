/** Helpers for moving between Journal entries and Vault notes. */

import { createNoteResolver } from "../../../shared/link-resolver";
import { noteFileName } from "../../../shared/note-file-name";

/** A unique note path at the Vault root named after the entry's first line. */
export const journalNotePath = (title: string, existing: ReadonlySet<string>) =>
  noteFileName(title, existing, "Journal note");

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
  return createNoteResolver(notes)(rawTarget.split("#")[0]);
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
