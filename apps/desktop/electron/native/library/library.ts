import fs from "node:fs";
import path from "node:path";
import {
  linkTarget,
  relativePath,
  relinkFile,
} from "../../../shared/vault-links";
import { validateAttachmentFolder } from "../../../src/lib/copper/attachment-folder";
import { MAX_PDF_FILE_SIZE } from "../constants";
import { CopperError } from "../errors";
import { validatePdfSignature } from "../files/classification";
import { updateProperties } from "../files/properties";
import { readFile, saveFile } from "../files/service";
import { openIndex } from "../index/db";
import { indexFilePath } from "../index/indexer";
import { resolveInVault, toPosix } from "../path";

export const LIBRARY_ITEM_TYPE = "library-item";

export interface LibraryItem {
  pdfPath: string;
  notePath: string;
}

function exists(absolute: string): boolean {
  try {
    fs.lstatSync(absolute);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

/** YAML scalar that stays a plain string. */
function yamlString(value: string): string {
  return JSON.stringify(value);
}

export function companionNoteContents(
  pdfPath: string,
  notePath: string,
  added: string,
): string {
  const pdfName = path.posix.basename(pdfPath);
  const title = pdfName.replace(/\.pdf$/i, "");
  return `---
type: ${LIBRARY_ITEM_TYPE}
source: ${yamlString(pdfPath)}
added: ${added}
---

# ${title}

[Open PDF](${linkTarget(relativePath(notePath, pdfPath))})
`;
}

function writeNew(absolute: string, contents: string): boolean {
  try {
    fs.writeFileSync(absolute, contents, { flag: "wx" });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
}

/**
 * Copies a PDF from outside the Vault into the library folder and writes its
 * companion note beside it. The stem gets the first numeric suffix for which
 * neither the PDF nor the note exists, so nothing is overwritten.
 */
export function importPdf(
  root: string,
  libraryFolder: string,
  source: string,
  added: string,
): LibraryItem {
  if (!fs.existsSync(source) || !fs.statSync(source).isFile()) {
    throw CopperError.invalid("The selected PDF is not a file");
  }
  // The reader and the file tree refuse larger PDFs, so don't copy one.
  if (fs.statSync(source).size > MAX_PDF_FILE_SIZE) {
    throw CopperError.invalid(
      `This PDF is larger than the ${MAX_PDF_FILE_SIZE / 1024 / 1024} MiB limit`,
    );
  }
  const head = Buffer.alloc(1024);
  const fd = fs.openSync(source, "r");
  try {
    fs.readSync(fd, head, 0, head.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  validatePdfSignature(head);
  const validation = validateAttachmentFolder(libraryFolder);
  if (!validation.valid) throw CopperError.invalid(validation.message);
  const folder = validation.folder;
  const directory = resolveInVault(root, folder);
  fs.mkdirSync(directory, { recursive: true });
  const stem = path.parse(path.basename(source)).name || "document";
  for (let n = 1; ; n += 1) {
    const base = `${stem}${n === 1 ? "" : `-${n}`}`;
    const pdfPath = toPosix(path.join(folder, `${base}.pdf`));
    const notePath = toPosix(path.join(folder, `${base}.md`));
    const pdfAbsolute = resolveInVault(root, pdfPath);
    const noteAbsolute = resolveInVault(root, notePath);
    if (exists(pdfAbsolute) || exists(noteAbsolute)) continue;
    try {
      fs.copyFileSync(source, pdfAbsolute, fs.constants.COPYFILE_EXCL);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw error;
    }
    if (
      !writeNew(noteAbsolute, companionNoteContents(pdfPath, notePath, added))
    ) {
      fs.rmSync(pdfAbsolute);
      continue;
    }
    return { pdfPath, notePath };
  }
}

/**
 * The companion note of a PDF in the Vault, written beside it when there is
 * none. A PDF has one note, however many parts of the app ask for it.
 */
export function ensureCompanionNote(
  root: string,
  dbPath: string,
  pdfInput: string,
  added: string,
): LibraryItem {
  const pdfPath = toPosix(path.relative(root, resolveInVault(root, pdfInput)));
  const notePath = openLibraryNote(root, dbPath, pdfPath);
  if (notePath) return { pdfPath, notePath };
  const item = createCompanionNote(root, pdfPath, added);
  indexFilePath(dbPath, root, item.notePath);
  return item;
}

/** Writes a new companion note beside a PDF that is already in the Vault. */
export function createCompanionNote(
  root: string,
  pdfInput: string,
  added: string,
): LibraryItem {
  const pdfAbsolute = resolveInVault(root, pdfInput);
  const pdfPath = toPosix(path.relative(root, pdfAbsolute));
  if (!/\.pdf$/i.test(pdfPath) || !fs.statSync(pdfAbsolute).isFile()) {
    throw CopperError.invalid("A companion note needs a PDF in the Vault");
  }
  const folder = path.posix.dirname(pdfPath);
  const stem = path.posix.basename(pdfPath).replace(/\.pdf$/i, "");
  for (let n = 1; ; n += 1) {
    const name = `${stem}${n === 1 ? "" : `-${n}`}.md`;
    const notePath = folder === "." ? name : `${folder}/${name}`;
    const contents = companionNoteContents(pdfPath, notePath, added);
    if (writeNew(resolveInVault(root, notePath), contents)) {
      return { pdfPath, notePath };
    }
  }
}

interface LibraryRow {
  path: string;
  source: string;
}

function libraryNotes(dbPath: string): LibraryRow[] {
  const db = openIndex(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT path, json_extract(frontmatter_json, '$.source') AS source
         FROM files
         WHERE json_valid(frontmatter_json)
           AND path NOT LIKE '.copper/%'
           AND json_extract(frontmatter_json, '$.type') = ?
           AND path NOT LIKE 'Archive/%'
         ORDER BY path`,
      )
      .all(LIBRARY_ITEM_TYPE) as { path: string; source: unknown }[];
    return rows.filter(
      (row): row is LibraryRow => typeof row.source === "string",
    );
  } finally {
    db.close();
  }
}

function inVault(root: string, relative: string): boolean {
  try {
    return exists(resolveInVault(root, relative));
  } catch {
    return false;
  }
}

/**
 * Finds the companion note for a PDF: first by exact `source`, then by a
 * note with the same PDF file name whose own PDF is gone, which means the PDF
 * moved outside Copper. A note whose PDF still exists belongs to that PDF.
 */
function libraryNoteRow(
  root: string,
  dbPath: string,
  pdfPath: string,
): LibraryRow | null {
  const rows = libraryNotes(dbPath);
  const exact = rows.find((row) => row.source === pdfPath);
  if (exact) return exact;
  const name = path.posix.basename(pdfPath).toLowerCase();
  const orphans = rows.filter(
    (row) =>
      path.posix.basename(row.source).toLowerCase() === name &&
      !inVault(root, row.source),
  );
  return orphans.length === 1 ? (orphans[0] ?? null) : null;
}

/** Points a companion note's `source` and its links at its PDF. */
function repoint(
  root: string,
  dbPath: string,
  note: { from: string; to: string },
  source: { from: string; to: string },
  isPdf: Parameters<typeof relinkFile>[2]["from"] = source.from,
): void {
  if (source.from !== source.to)
    updateProperties(root, note.to, { source: source.to });
  const [contents, revision] = readFile(root, note.to);
  const next = relinkFile(contents, note, { from: isPdf, to: source.to });
  if (next !== contents) saveFile(root, note.to, next, revision.hash);
  else if (source.from === source.to && note.from === note.to) return;
  indexFilePath(dbPath, root, note.to);
}

/**
 * Finds a PDF's companion note and repairs it when the PDF or the note was
 * moved outside Copper: links to a file of the PDF's name that is no longer
 * there lead to the PDF again, so its highlights show.
 */
export function openLibraryNote(
  root: string,
  dbPath: string,
  pdfPath: string,
): string | null {
  const row = libraryNoteRow(root, dbPath, pdfPath);
  if (!row || !inVault(root, row.path)) return null;
  const name = path.posix.basename(pdfPath).toLowerCase();
  const isLost = (found: string | null, target: string) =>
    path.posix.basename(target).toLowerCase() === name &&
    (found === null || !inVault(root, found));
  if (inVault(root, pdfPath)) {
    try {
      const note = { from: row.path, to: row.path };
      repoint(root, dbPath, note, { from: row.source, to: pdfPath }, isLost);
    } catch {
      // A note that can't be changed right now can still be opened.
    }
  }
  return row.path;
}

/**
 * Keeps companion notes connected after a PDF, a note or a folder with either
 * is renamed through Copper: `source` and every link to the PDF, highlights
 * included, point at the new place. A note that can't be updated is skipped,
 * because the rename itself already succeeded.
 */
export function followLibraryRename(
  root: string,
  dbPath: string,
  fromInput: string,
  to: string,
): void {
  const from = toPosix(fromInput);
  const moved = (value: string) =>
    value === from
      ? to
      : value.startsWith(`${from}/`)
        ? `${to}${value.slice(from.length)}`
        : value;
  let rows: LibraryRow[];
  try {
    rows = libraryNotes(dbPath);
  } catch {
    return;
  }
  for (const row of rows) {
    const note = { from: row.path, to: moved(row.path) };
    const pdf = { from: row.source, to: moved(row.source) };
    if (note.from === note.to && pdf.from === pdf.to) continue;
    try {
      repoint(root, dbPath, note, pdf);
    } catch {
      // Broken frontmatter or a missing note must not block the others.
    }
  }
}
