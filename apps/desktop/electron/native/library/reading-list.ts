import path from "node:path";
import { countWords } from "../../../shared/count-words";
import {
  CLIP_NOTE,
  PDF_NOTE,
  READING_PROPERTY,
  type ReadingItem,
  readingState,
  siteOf,
} from "../../../shared/reading-list";
import { openIndex } from "../index/db";
import { visibleFolders, visibleNotes } from "../visible-notes";

interface Row {
  id: number;
  path: string;
  title: string;
  mtimeNs: number;
  frontmatter: string;
}

const nameOf = (file: string) => path.posix.basename(file).toLowerCase();

/** PDFs and clipped pages of the Library, also those that are not on the list. */
export function readingItems(
  dbPath: string,
  hidden: readonly string[] = [],
): ReadingItem[] {
  const db = openIndex(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT f.id, f.path, f.title, f.mtime_ns AS mtimeNs,
                f.frontmatter_json AS frontmatter
         FROM files f
         WHERE json_valid(f.frontmatter_json)
           AND json_extract(f.frontmatter_json, '$.type') IN (?, ?)
           AND f.path NOT LIKE 'Archive/%'
           AND ${visibleNotes("f.path")}${visibleFolders(hidden, "f.path")}
         ORDER BY f.mtime_ns DESC, f.path`,
      )
      .all(PDF_NOTE, CLIP_NOTE) as Row[];
    const pdfs = db.prepare("SELECT path, pages FROM pdf_files").all() as {
      path: string;
      pages: number | null;
    }[];
    const byPath = new Map(pdfs.map((pdf) => [pdf.path, pdf]));
    /** Names that only one PDF has. */
    const byName = new Map<string, (typeof pdfs)[number] | undefined>();
    for (const pdf of pdfs) {
      const name = nameOf(pdf.path);
      byName.set(name, byName.has(name) ? undefined : pdf);
    }
    const taken = new Set<string>();
    const body = db.prepare("SELECT body FROM note_texts WHERE id = ?").pluck();
    return rows.flatMap((row): ReadingItem[] => {
      const values = JSON.parse(row.frontmatter) as Record<string, unknown>;
      const item = {
        note: row.path,
        title: row.title,
        state: readingState(values[READING_PROPERTY]),
        mtimeNs: row.mtimeNs,
      };
      if (values.type === CLIP_NOTE) {
        const site = siteOf(values.source);
        return [
          {
            ...item,
            kind: "page",
            path: row.path,
            ...(site ? { site } : {}),
            ...(item.state
              ? { words: countWords(String(body.get(row.id) ?? "")) }
              : {}),
          },
        ];
      }
      const source = String(values.source ?? "");
      // Another program can have moved the PDF. Its reader repairs the note.
      const pdf = byPath.get(source) ?? byName.get(nameOf(source));
      if (!pdf || taken.has(pdf.path)) return [];
      taken.add(pdf.path);
      return [
        {
          ...item,
          kind: "pdf",
          path: pdf.path,
          ...(pdf.pages ? { pages: pdf.pages } : {}),
        },
      ];
    });
  } finally {
    db.close();
  }
}
