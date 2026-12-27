import type {
  NoteRecord,
  PropertyValue,
} from "../../src/lib/copper/note-views";
import { openIndex } from "./index/db";
import { matchNotes, type NoteSearchOptions } from "./note-search";
import { snippetOf } from "./search";
import { visibleFolders, visibleNotes } from "./visible-notes";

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
  options: NoteSearchOptions = {},
): NoteRecord[] {
  const { hidden = [] } = options;
  const db = openIndex(dbPath);
  try {
    const found = query.trim() ? matchNotes(db, query, options) : null;
    const place = new Map(found?.notes.map((note, at) => [note.path, at]));
    const text = db.prepare("SELECT body FROM note_texts WHERE id = ?").pluck();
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
        `SELECT f.id, f.path, f.title, f.mtime_ns AS mtimeNs,
                f.frontmatter_json AS frontmatter,
                f.image,
                COALESCE(substr(n.body, 1, 320), '') AS snippet
         FROM files f
         LEFT JOIN note_texts n ON n.id = f.id
         WHERE f.path NOT LIKE 'Archive/%'
           AND ${visibleNotes("f.path")}${visibleFolders(hidden, "f.path")}
         ORDER BY f.mtime_ns DESC`,
      )
      .all() as (Omit<NoteRecord, "tags" | "properties" | "image"> & {
      frontmatter: string | null;
      image: string | null;
      id: number;
    })[];
    const records = rows.flatMap(({ id, frontmatter, image, ...row }) =>
      found && !place.has(row.path)
        ? []
        : [
            {
              ...row,
              ...(image ? { image } : {}),
              snippet: found?.words.length
                ? snippetOf(String(text.get(id) ?? ""), found.words)
                : row.snippet,
              tags: [...(tags.get(row.path) ?? [])],
              properties: plainProperties(frontmatter),
            },
          ],
    );
    // A search decides the order: the best match, or what it sorts by.
    return found
      ? records.sort(
          (a, b) => (place.get(a.path) ?? 0) - (place.get(b.path) ?? 0),
        )
      : records;
  } finally {
    db.close();
  }
}
