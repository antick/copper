import path from "node:path";
import { wikiNamer } from "../../shared/link-namer";
import { fitsWikiLink, wikiLinkParts } from "../../shared/note-links";
import { isHiddenPath } from "../../src/lib/copper/attachment-folder";
import { openIndex } from "./index/db";
import { createLinkResolver } from "./index/indexer";
import { linkableNotes } from "./note-links";
import { visibleNotes } from "./visible-notes";

export interface LinkSuggestion {
  path: string;
  title: string;
  alias?: string;
  heading?: string;
  link: string | null;
}

const NOTE_LIMIT = 8;
const HEADING_LIMIT = 5;
const NOTE_HEADING_LIMIT = 20;

/** Lower is better, and undefined means no match. */
function rank(name: string, query: string): number | undefined {
  const at = name.toLowerCase().indexOf(query);
  if (at < 0) return undefined;
  if (at === 0) return 0;
  return /[\p{L}\p{N}]/u.test(name[at - 1] ?? "") ? 2 : 1;
}

function aliasesOf(frontmatter: string | null): string[] {
  if (!frontmatter?.includes('"aliases"')) return [];
  try {
    const { aliases } = JSON.parse(frontmatter) as { aliases?: unknown };
    return [aliases]
      .flat()
      .filter((alias): alias is string => typeof alias === "string");
  } catch {
    return [];
  }
}

/**
 * Suggests what a wiki link could lead to. `Note#` lists the headings of that
 * note, and `#` the headings of the note being written.
 */
export function suggestLinks(
  dbPath: string,
  input: string,
  from: string,
  hidden: readonly string[] = [],
): LinkSuggestion[] {
  const notes = linkableNotes(dbPath);
  const nameOf = wikiNamer(notes);
  const { note, heading } = wikiLinkParts(input);
  const db = openIndex(dbPath);
  try {
    if (heading) {
      const target = note ? createLinkResolver(notes)(note) : from;
      if (!target) return [];
      const query = heading.slice(1).trim().toLowerCase();
      const title = notes.find((item) => item.path === target)?.title ?? note;
      const link = note ? nameOf(target) : "";
      const rows = db
        .prepare("SELECT text FROM headings WHERE file_path = ? ORDER BY line")
        .all(target) as { text: string }[];
      return rows
        .filter(
          ({ text }) =>
            fitsWikiLink(text) && text.toLowerCase().includes(query),
        )
        .slice(0, NOTE_HEADING_LIMIT)
        .map(({ text }) => ({
          path: target,
          title,
          heading: text,
          link: link === null ? null : `${link}#${text}`,
        }));
    }
    const query = note.toLowerCase();
    const found: (LinkSuggestion & { score: number })[] = [];
    for (const row of db
      .prepare(
        `SELECT path, title, frontmatter_json AS frontmatter FROM files
         WHERE ${visibleNotes()} AND path NOT LIKE 'Archive/%'
         ORDER BY mtime_ns DESC`,
      )
      .iterate() as Iterable<{
      path: string;
      title: string;
      frontmatter: string | null;
    }>) {
      if (row.path === from || isHiddenPath(row.path, hidden)) continue;
      const names = [row.title, path.posix.parse(row.path).name];
      const scores = names.flatMap((name) => rank(name, query) ?? []);
      let score = scores.length ? Math.min(...scores) : undefined;
      let alias: string | undefined;
      if (score === undefined) {
        alias = aliasesOf(row.frontmatter).find(
          (name) => rank(name, query) !== undefined,
        );
        if (alias) score = 3;
        else if (row.path.toLowerCase().includes(query)) score = 4;
      }
      if (score === undefined) continue;
      found.push({
        path: row.path,
        title: row.title,
        ...(alias ? { alias } : {}),
        link: nameOf(row.path),
        score,
      });
      // Recent notes come first, so an empty search needs no more of them.
      if (!query && found.length === NOTE_LIMIT) break;
    }
    const matches = found
      .sort((a, b) => a.score - b.score)
      .slice(0, NOTE_LIMIT)
      .map(({ score: _score, ...item }) => item);
    if (!query) return matches;
    const headings: LinkSuggestion[] = [];
    for (const row of db
      .prepare(
        `SELECT h.file_path AS path, h.text, f.title FROM headings h
         JOIN files f ON f.path = h.file_path
         WHERE ${visibleNotes("h.file_path")} AND h.file_path NOT LIKE 'Archive/%'
         ORDER BY f.mtime_ns DESC, h.line`,
      )
      .iterate() as Iterable<{ path: string; text: string; title: string }>) {
      if (
        rank(row.text, query) === undefined ||
        !fitsWikiLink(row.text) ||
        // The note itself is already in the list.
        row.text === row.title ||
        isHiddenPath(row.path, hidden)
      )
        continue;
      const name = row.path === from ? "" : nameOf(row.path);
      headings.push({
        path: row.path,
        title: row.title,
        heading: row.text,
        link: name === null ? null : `${name}#${row.text}`,
      });
      if (headings.length === HEADING_LIMIT) break;
    }
    return [...matches, ...headings];
  } finally {
    db.close();
  }
}
