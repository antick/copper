import type {
  NoteRecord,
  PropertyValue,
} from "../../src/lib/copper/note-views";
import { openIndex } from "./index/db";
import { searchNotes, visibleFolders, visibleNotes } from "./search";

/** Keeps the frontmatter values a list can show: plain values and lists. */
export function plainProperties(
  frontmatter: string | null,
): Record<string, PropertyValue> {
  let values: unknown;
  try {
    values = JSON.parse(frontmatter ?? "{}");
  } catch {
    return {};
  }
  if (!values || typeof values !== "object" || Array.isArray(values)) return {};
  return Object.fromEntries(
    Object.entries(values).flatMap(([name, value]) => {
      if (["__proto__", "prototype", "constructor", "title"].includes(name))
        return [];
      if (Array.isArray(value))
        return [
          [
            name,
            value
              .filter((item) => item !== null && typeof item !== "object")
              .map(String),
          ],
        ];
      return ["string", "number", "boolean"].includes(typeof value)
        ? [[name, value as PropertyValue]]
        : [];
    }),
  );
}

/** Every note with its properties, or only the ones that match a search. */
export function noteRecords(
  dbPath: string,
  query = "",
  hidden: readonly string[] = [],
): NoteRecord[] {
  const matches = query.trim()
    ? new Map(
        searchNotes(dbPath, query, false, hidden).map((hit) => [hit.path, hit]),
      )
    : null;
  const db = openIndex(dbPath);
  try {
    const tags = new Map<string, Set<string>>();
    for (const row of db
      .prepare("SELECT file_path AS path, tag FROM tags")
      .iterate() as Iterable<{ path: string; tag: string }>) {
      const found = tags.get(row.path);
      if (found) found.add(row.tag);
      else tags.set(row.path, new Set([row.tag]));
    }
    const rows = db
      .prepare(
        `SELECT f.path, f.title, f.mtime_ns AS mtimeNs,
                f.frontmatter_json AS frontmatter,
                COALESCE(substr(n.body, 1, 140), '') AS snippet
         FROM files f
         LEFT JOIN fts_notes n ON n.path = f.path
         WHERE f.path NOT LIKE 'Archive/%'
           AND ${visibleNotes("f.path")}${visibleFolders(hidden, "f.path")}
         ORDER BY f.mtime_ns DESC`,
      )
      .all() as (Omit<NoteRecord, "tags" | "properties"> & {
      frontmatter: string | null;
    })[];
    return rows.flatMap(({ frontmatter, ...row }) =>
      matches && !matches.has(row.path)
        ? []
        : [
            {
              ...row,
              snippet: matches?.get(row.path)?.snippet || row.snippet,
              tags: [...(tags.get(row.path) ?? [])],
              properties: plainProperties(frontmatter),
            },
          ],
    );
  } finally {
    db.close();
  }
}
