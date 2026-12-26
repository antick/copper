import { findTermLines, lineExcerpt } from "../../shared/find-lines";
import { SEARCH_LIMIT } from "../../shared/search-limit";
import { openIndex } from "./index/db";
import { matchNotes, type NoteSearchOptions } from "./note-search";
import { visibleFolders, visibleNotes } from "./visible-notes";

export interface SearchHit {
  path: string;
  title: string;
  snippet: string;
  tags: string[];
  mtimeNs: number;
  /** Vault path of the first image in the note. */
  image?: string;
}

type Db = ReturnType<typeof openIndex>;

export function tagsOf(db: Db, filePath: string): string[] {
  return db
    .prepare("SELECT DISTINCT tag FROM tags WHERE file_path = ?")
    .pluck()
    .all(filePath) as string[];
}

/** The line that says most of the search, or the start of the note. */
export function snippetOf(body: string, words: readonly string[][]): string {
  const [first] = findTermLines(body, words, 1).matches;
  if (!first) return body.slice(0, 140);
  return lineExcerpt(body.split("\n")[first.line] ?? "", first.from, first.to)
    .text;
}

export function searchNotes(
  dbPath: string,
  query: string,
  options: NoteSearchOptions = {},
): SearchHit[] {
  if (!query.trim()) return [];
  const db = openIndex(dbPath);
  try {
    const { notes, words } = matchNotes(db, query, options);
    const text = db.prepare("SELECT body FROM note_texts WHERE id = ?").pluck();
    return notes.slice(0, SEARCH_LIMIT).map(({ id, image, ...note }) => ({
      ...note,
      snippet: snippetOf(String(text.get(id) ?? ""), words),
      tags: tagsOf(db, note.path),
      ...(image ? { image } : {}),
    }));
  } finally {
    db.close();
  }
}

/** Title fallback for wiki links outside the paged Notes list. */
export function notePathByTitle(dbPath: string, title: string): string | null {
  const db = openIndex(dbPath);
  try {
    // SQLite NOCASE folds ASCII only. Match the renderer for Unicode titles.
    const lower = title.toLowerCase();
    const rows = db
      .prepare(
        `SELECT path,title FROM files WHERE ${visibleNotes()} AND path NOT LIKE 'Archive/%' ORDER BY path`,
      )
      .iterate() as Iterable<{ path: string; title: string }>;
    for (const row of rows)
      if (row.title.toLowerCase() === lower) return row.path;
    return null;
  } finally {
    db.close();
  }
}

export function notesInFolder(
  dbPath: string,
  folder: string,
  hidden: readonly string[] = [],
): SearchHit[] {
  const db = openIndex(dbPath);
  try {
    let sql: string;
    const params: string[] = [];
    if (!folder || folder === "all") {
      sql = "f.path NOT LIKE 'Archive/%'";
    } else if (folder === "Archive") {
      sql = "f.path LIKE ? || '/%'";
      params.push("Archive");
    } else {
      sql =
        "(f.parent_path = ? OR f.path LIKE ? || '/%') AND f.path NOT LIKE 'Archive/%'";
      params.push(folder, folder);
    }
    const rows = db
      .prepare(
        `SELECT f.path, f.title, COALESCE(substr(n.body, 1, 240), '') as snippet, f.mtime_ns, f.image
         FROM files f
         LEFT JOIN note_texts n ON n.id = f.id
         WHERE ${sql} AND ${visibleNotes("f.path")}${visibleFolders(hidden, "f.path")}
         ORDER BY f.mtime_ns DESC
         LIMIT 500`,
      )
      .all(...params) as Array<{
      path: string;
      title: string;
      snippet: string;
      mtime_ns: number;
      image: string | null;
    }>;
    return rows.map((row) => ({
      path: row.path,
      title: row.title,
      snippet: row.snippet,
      tags: tagsOf(db, row.path),
      mtimeNs: row.mtime_ns,
      ...(row.image ? { image: row.image } : {}),
    }));
  } finally {
    db.close();
  }
}
