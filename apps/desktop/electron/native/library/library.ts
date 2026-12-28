import fs from "node:fs";
import path from "node:path";
import { PDF_NOTE } from "../../../shared/reading-list";
import {
  isArchivedNote,
  linkTarget,
  relativePath,
  relinkFile,
  unarchivedPath,
} from "../../../shared/vault-links";
import { validateNoteFolder } from "../../../src/lib/copper/attachment-folder";
import { MAX_PDF_FILE_SIZE } from "../constants";
import { CopperError } from "../errors";
import { validatePdfSignature } from "../files/classification";
import { updateProperties, withProperties } from "../files/properties";
import { readFile, saveFile } from "../files/service";
import { openIndex } from "../index/db";
import { indexFilePath, indexSavedFile } from "../index/indexer";
import { assertMovable, assertUnlocked } from "../locks";
import type { LinkPreview } from "../note-links";
import { resolveInVault, toPosix } from "../path";

export const LIBRARY_ITEM_TYPE = PDF_NOTE;

export interface LibraryItem {
  pdfPath: string;
  notePath: string;
  /** Where the note was in Archive, when asking for it restored it. */
  restoredFrom?: string;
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
  /** A PDF that was just added starts on the reading list. */
  unread = false,
): string {
  const pdfName = path.posix.basename(pdfPath);
  const title = pdfName.replace(/\.pdf$/i, "");
  return `---
type: ${LIBRARY_ITEM_TYPE}
source: ${yamlString(pdfPath)}
added: ${added}
${unread ? "reading: unread\n" : ""}---

# ${title}

[Open PDF](${linkTarget(relativePath(notePath, pdfPath))})
`;
}

function writeNew(absolute: string, contents: string): boolean {
  if (exists(absolute)) return false;
  assertUnlocked(absolute);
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
  const validation = validateNoteFolder(libraryFolder);
  if (!validation.valid) throw CopperError.invalid(validation.message);
  const folder = validation.folder;
  const directory = resolveInVault(root, folder);
  assertUnlocked(directory);
  fs.mkdirSync(directory, { recursive: true });
  const stem = path.parse(path.basename(source)).name || "document";
  for (let n = 1; ; n += 1) {
    const base = `${stem}${n === 1 ? "" : `-${n}`}`;
    const pdfPath = toPosix(path.join(folder, `${base}.pdf`));
    const notePath = toPosix(path.join(folder, `${base}.md`));
    const pdfAbsolute = resolveInVault(root, pdfPath);
    const noteAbsolute = resolveInVault(root, notePath);
    if (exists(pdfAbsolute) || exists(noteAbsolute)) continue;
    assertUnlocked(pdfAbsolute);
    assertUnlocked(noteAbsolute);
    try {
      fs.copyFileSync(source, pdfAbsolute, fs.constants.COPYFILE_EXCL);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw error;
    }
    if (
      !writeNew(
        noteAbsolute,
        companionNoteContents(pdfPath, notePath, added, true),
      )
    ) {
      fs.rmSync(pdfAbsolute);
      continue;
    }
    return { pdfPath, notePath };
  }
}

/**
 * The companion note of a PDF in the Vault, written beside it when there is
 * none. A PDF has one note, however many parts of the app ask for it, so an
 * archived note is restored instead of starting a second one.
 */
export function ensureCompanionNote(
  root: string,
  dbPath: string,
  pdfInput: string,
  added: string,
): LibraryItem {
  const pdfPath = toPosix(path.relative(root, resolveInVault(root, pdfInput)));
  const notePath = openLibraryNote(root, dbPath, pdfPath);
  if (notePath && isArchivedNote(notePath)) {
    const restored = restoreCompanionNote(root, notePath);
    indexSavedFile(dbPath, root, restored, notePath);
    return { pdfPath, notePath: restored, restoredFrom: notePath };
  }
  if (notePath) return { pdfPath, notePath };
  const item = createCompanionNote(root, pdfPath, added);
  indexSavedFile(dbPath, root, item.notePath);
  return item;
}

/**
 * Moves a note from Archive back to its folder, where its relative links work.
 * It gets a numeric suffix when another file took its name.
 */
function restoreCompanionNote(root: string, archived: string): string {
  const { dir, name, ext } = path.posix.parse(unarchivedPath(archived));
  for (let n = 1; ; n += 1) {
    const target = path.posix.join(
      dir,
      `${name}${n === 1 ? "" : `-${n}`}${ext}`,
    );
    const absolute = resolveInVault(root, target);
    if (exists(absolute)) continue;
    const source = resolveInVault(root, archived);
    assertMovable(source);
    assertUnlocked(absolute);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.renameSync(source, absolute);
    return target;
  }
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
 * An archived note counts only when no other note matches.
 */
function libraryNoteRow(
  root: string,
  dbPath: string,
  pdfPath: string,
): LibraryRow | null {
  const name = path.posix.basename(pdfPath).toLowerCase();
  // The index can still list a note that was just moved or deleted.
  const rows = libraryNotes(dbPath).filter(
    (row) =>
      path.posix.basename(row.source).toLowerCase() === name &&
      inVault(root, row.path),
  );
  for (const archived of [false, true]) {
    const group = rows.filter((row) => isArchivedNote(row.path) === archived);
    const exact = group.find((row) => row.source === pdfPath);
    if (exact) return exact;
    const orphans = group.filter((row) => !inVault(root, row.source));
    if (orphans.length === 1) return orphans[0] ?? null;
    // Several notes could be the one, so an archived one is no better guess.
    if (orphans.length > 1) return null;
  }
  return null;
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
  const next = relinkFile(
    contents,
    { from: unarchivedPath(note.from), to: unarchivedPath(note.to) },
    { from: isPdf, to: source.to },
  );
  if (next !== contents) saveFile(root, note.to, next, revision.hash);
  else if (source.from === source.to && note.from === note.to) return;
  indexFilePath(dbPath, root, note.to);
}

/**
 * Finds a PDF's companion note and repairs it when the PDF or the note was
 * moved outside Copper: links to a file of the PDF's name that is no longer
 * there lead to the PDF again, so its highlights show. The path is in Archive
 * when the only note is archived.
 */
export function openLibraryNote(
  root: string,
  dbPath: string,
  pdfPath: string,
): string | null {
  const row = libraryNoteRow(root, dbPath, pdfPath);
  if (!row) return null;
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
  preview?: LinkPreview,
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
    if (preview) preview.unchecked = true;
    return;
  }
  for (const row of rows) {
    const note = { from: row.path, to: moved(row.path) };
    const pdf = { from: row.source, to: moved(row.source) };
    if (note.from === note.to && pdf.from === pdf.to) continue;
    try {
      if (!preview) {
        repoint(root, dbPath, note, pdf);
        continue;
      }
      // The ordinary link pass may already have changed this companion note.
      const previous = preview.edits.find((edit) => edit.source === note.from);
      const [contents, revision] = readFile(root, note.from);
      let next = previous?.next ?? contents;
      if (pdf.from !== pdf.to) next = withProperties(next, { source: pdf.to });
      next = relinkFile(
        next,
        { from: unarchivedPath(note.from), to: unarchivedPath(note.to) },
        pdf,
      );
      if (previous) previous.next = next;
      else if (next !== contents)
        preview.edits.push({
          source: note.from,
          place: note.to,
          contents,
          next,
          hash: revision.hash,
        });
    } catch {
      if (preview) preview.unchecked = true;
    }
  }
}
