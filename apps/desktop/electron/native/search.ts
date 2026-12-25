import { SEARCH_LIMIT } from "../../shared/search-limit";
import { ARCHIVE_DIR, COPPER_DIR } from "../../shared/task-paths";
import { openIndex } from "./index/db";

export const visibleNotes = (column = "path") =>
  `(${column} NOT GLOB '${COPPER_DIR}/*' AND ${column} NOT GLOB '${ARCHIVE_DIR}/${COPPER_DIR}/*')`;

/** Leaves out notes in folders the user hid from the Vault. */
export function visibleFolders(
  folders: readonly string[],
  column = "path",
): string {
  return folders
    .map((folder) => {
      const prefix = `${folder}/`;
      return ` AND substr(${column}, 1, ${[...prefix].length}) <> '${prefix.replaceAll("'", "''")}'`;
    })
    .join("");
}

export interface SearchHit {
  path: string;
  title: string;
  snippet: string;
  tags: string[];
  mtimeNs: number;
  /** Vault path of the first image in the note. */
  image?: string;
}

function ftsQuery(query: string): string {
  const terms = query.match(/[\p{L}\p{M}\p{N}_-]+/gu) ?? [];
  return terms
    .filter((term) => /[\p{L}\p{N}]/u.test(term))
    .map((term) => `"${term.replaceAll('"', '""')}"*`)
    .join(" OR ");
}

function tagsFor(db: ReturnType<typeof openIndex>, filePath: string): string[] {
  return db
    .prepare("SELECT DISTINCT tag FROM tags WHERE file_path = ?")
    .all(filePath)
    .map((row) => (row as { tag: string }).tag);
}

export function searchNotes(
  dbPath: string,
  query: string,
  archiveOnly = false,
  hidden: readonly string[] = [],
): SearchHit[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }
  const db = openIndex(dbPath);
  try {
    const archiveFilter = archiveOnly
      ? "path LIKE 'Archive/%'"
      : "path NOT LIKE 'Archive/%'";
    const parts: Array<[string, string, string]> = [];
    const fts = ftsQuery(trimmed);
    if (fts) {
      const rows = db
        .prepare(
          `SELECT path, title, snippet(fts_notes, 2, '', '', '…', 12) AS snippet
           FROM fts_notes
           WHERE fts_notes MATCH ?
             AND ${archiveFilter}
             AND ${visibleNotes()}${visibleFolders(hidden)}
           ORDER BY rank
           LIMIT ${SEARCH_LIMIT}`,
        )
        .all(fts) as Array<{ path: string; title: string; snippet: string }>;
      for (const row of rows) {
        parts.push([row.path, row.title, row.snippet ?? ""]);
      }
    }
    const escaped = trimmed.replace(/[\\%_]/g, (character) => `\\${character}`);
    const like = `%${escaped}%`;
    const fileFilter = archiveOnly
      ? "path LIKE 'Archive/%'"
      : "path NOT LIKE 'Archive/%'";
    const tagFilter = archiveOnly
      ? "file_path LIKE 'Archive/%'"
      : "file_path NOT LIKE 'Archive/%'";
    const extra = db
      .prepare(
        `SELECT path, title FROM files
         WHERE (path LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\') AND ${fileFilter} AND ${visibleNotes()}${visibleFolders(hidden)}
         UNION
         SELECT file_path, file_path FROM tags
         WHERE tag LIKE ? ESCAPE '\\' AND ${tagFilter} AND ${visibleNotes("file_path")}${visibleFolders(hidden, "file_path")}
         LIMIT ${SEARCH_LIMIT}`,
      )
      .all(like, like, like) as Array<{ path: string; title: string }>;
    for (const row of extra) {
      if (!parts.some(([p]) => p === row.path)) {
        parts.push([row.path, row.title, ""]);
      }
    }
    return parts.map(([filePath, title, snippet]) => {
      const mtime = db
        .prepare("SELECT mtime_ns, image FROM files WHERE path = ?")
        .get(filePath) as
        | { mtime_ns: number; image: string | null }
        | undefined;
      return {
        path: filePath,
        title,
        snippet,
        tags: tagsFor(db, filePath),
        mtimeNs: mtime?.mtime_ns ?? 0,
        ...(mtime?.image ? { image: mtime.image } : {}),
      };
    });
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
         LEFT JOIN fts_notes n ON n.path = f.path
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
      tags: tagsFor(db, row.path),
      mtimeNs: row.mtime_ns,
      ...(row.image ? { image: row.image } : {}),
    }));
  } finally {
    db.close();
  }
}
