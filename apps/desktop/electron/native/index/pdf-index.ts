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

/** Adds pages, unless the PDF changed or went away while it was read. */
function addPages(
  dbPath: string,
  id: number,
  pages: readonly PdfPageText[],
): boolean {
  return withIndex(dbPath, (db) => {
    if (!db.prepare("SELECT 1 FROM pdf_files WHERE id = ?").get(id))
      return false;
    const page = db.prepare(
      "INSERT INTO pdf_pages (file_id, page, body) VALUES (?, ?, ?)",
    );
    const words = db.prepare(
      "INSERT INTO fts_pdf_pages (rowid, body) VALUES (?, ?)",
    );
    for (const { page: number, text } of pages)
      words.run(page.run(id, number, text).lastInsertRowid, indexText(text));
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
            `SELECT id, path FROM pdf_files WHERE state = 'waiting'
             ORDER BY mtime_ns DESC, id LIMIT 1`,
          )
          .get() as Waiting | undefined;
        // Copper can have ended in the middle of it.
        if (row) deletePages(db, row.id);
        return row;
      });
      if (!next) return true;
      const { id } = next;
      let count: number | null = null;
      const readable = await reader.read(
        resolveInVault(vaultRoot, next.path),
        (pages) => {
          count = pages;
        },
        (pages) => !signal?.aborted && addPages(dbPath, id, pages),
      );
      if (signal?.aborted) return false;
      withIndex(dbPath, (db) =>
        db
          .prepare("UPDATE pdf_files SET state = ?, pages = ? WHERE id = ?")
          .run(readable ? "read" : "unreadable", count, id),
      );
    } catch (error) {
      if (isIndexBusy(error)) return false;
      throw error;
    }
  }
  return false;
}
