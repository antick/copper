import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { indexText } from "../../../shared/search-text";
import { MAX_PDF_FILE_SIZE } from "../constants";
import { resolveInVault } from "../path";
import { isIndexBusy, isIndexReady, openIndex } from "./db";
import type { PdfPageText, PdfTextReader } from "./pdf-text";

export const isPdfPath = (file: string) => /\.pdf$/i.test(file);

export function deletePdf(db: Database.Database, relative: string): void {
  const id = db
    .prepare("SELECT id FROM pdf_files WHERE path = ?")
    .pluck()
    .get(relative) as number | undefined;
  if (id === undefined) return;
  deletePages(db, id);
  db.prepare("DELETE FROM pdf_files WHERE id = ?").run(id);
}

function deletePages(db: Database.Database, id: number): void {
  db.prepare(
    "DELETE FROM fts_pdf_pages WHERE rowid IN (SELECT id FROM pdf_pages WHERE file_id = ?)",
  ).run(id);
  db.prepare("DELETE FROM pdf_pages WHERE file_id = ?").run(id);
}

/** Lists a PDF by its name. Its text waits for `readWaitingPdfs`. */
export function notePdf(
  db: Database.Database,
  absolute: string,
  relative: string,
): void {
  const meta = fs.statSync(absolute, { throwIfNoEntry: false });
  if (!meta) {
    deletePdf(db, relative);
    return;
  }
  const mtime = Math.trunc(meta.mtimeMs * 1_000_000);
  const same = db
    .prepare(
      "SELECT 1 FROM pdf_files WHERE path = ? AND mtime_ns = ? AND size_bytes = ?",
    )
    .get(relative, mtime, meta.size);
  // Reading a PDF takes long, so one that did not change is left alone.
  if (same) return;
  deletePdf(db, relative);
  const parent = path.posix.dirname(relative);
  db.prepare(
    `INSERT INTO pdf_files (path, parent_path, name, title, mtime_ns, size_bytes, state)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    relative,
    parent === "." ? "" : parent,
    path.posix.basename(relative),
    path.posix.basename(relative).replace(/\.pdf$/i, ""),
    mtime,
    meta.size,
    meta.size > MAX_PDF_FILE_SIZE ? "unreadable" : "waiting",
  );
}

interface Waiting {
  id: number;
  path: string;
  mtime: number;
  /** Pages that were added so far. */
  added: number;
}

/** Opens the index for a moment, so nothing holds it while a PDF is read. */
function withIndex<T>(dbPath: string, run: (db: Database.Database) => T): T {
  const db = openIndex(dbPath);
  try {
    return db.transaction(() => run(db)).immediate();
  } finally {
    db.close();
  }
}

/**
 * Whether a row is still the PDF that is being read, with the pages that were
 * added. It can change or go away, and an index that was built again has other
 * numbers and none of the pages.
 */
const isStill = (db: Database.Database, { id, path, mtime, added }: Waiting) =>
  db
    .prepare(
      `SELECT 1 FROM pdf_files WHERE id = ? AND path = ? AND mtime_ns = ? AND state = 'waiting'
         AND (SELECT count(*) FROM pdf_pages WHERE file_id = pdf_files.id) = ?`,
    )
    .get(id, path, mtime, added) !== undefined;

/** Adds pages, unless the PDF changed or went away while it was read. */
function addPages(
  dbPath: string,
  file: Waiting,
  pages: readonly PdfPageText[],
): boolean {
  const { id } = file;
  return withIndex(dbPath, (db) => {
    if (!isStill(db, file)) return false;
    const page = db.prepare(
      "INSERT INTO pdf_pages (file_id, page, body) VALUES (?, ?, ?)",
    );
    const words = db.prepare(
      "INSERT INTO fts_pdf_pages (rowid, body) VALUES (?, ?)",
    );
    for (const { page: number, text } of pages)
      words.run(page.run(id, number, text).lastInsertRowid, indexText(text));
    file.added += pages.length;
    return true;
  });
}

/**
 * Reads the text of the PDFs that wait for it, one at a time. A damaged or
 * protected PDF is only listed by name until it changes. Returns whether all
 * are read; another process can be writing to the index.
 */
export async function readWaitingPdfs(
  dbPath: string,
  vaultRoot: string,
  reader: PdfTextReader,
  signal?: AbortSignal,
): Promise<boolean> {
  while (!signal?.aborted) {
    try {
      // Reading never starts an index of its own.
      if (!isIndexReady(dbPath)) return true;
      const next = withIndex(dbPath, (db) => {
        const row = db
          .prepare(
            `SELECT id, path, mtime_ns AS mtime FROM pdf_files WHERE state = 'waiting'
             ORDER BY mtime_ns DESC, id LIMIT 1`,
          )
          .get() as Omit<Waiting, "added"> | undefined;
        // Copper can have ended in the middle of it.
        if (row) deletePages(db, row.id);
        return row && { ...row, added: 0 };
      });
      if (!next) return true;
      let count: number | null = null;
      const readable = await reader.read(
        resolveInVault(vaultRoot, next.path),
        (pages) => {
          count = pages;
        },
        (pages) => !signal?.aborted && addPages(dbPath, next, pages),
      );
      if (signal?.aborted) return false;
      withIndex(dbPath, (db) => {
        if (isStill(db, next))
          db.prepare(
            "UPDATE pdf_files SET state = ?, pages = ? WHERE id = ?",
          ).run(readable ? "read" : "unreadable", count, next.id);
      });
    } catch (error) {
      if (isIndexBusy(error)) return false;
      throw error;
    }
  }
  return false;
}
