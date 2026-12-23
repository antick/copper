import fs from "node:fs";
import path from "node:path";
import { validateAttachmentFolder } from "../../../src/lib/copper/attachment-folder";
import { CopperError } from "../errors";
import { validatePdfSignature } from "../files/classification";
import { updateProperties } from "../files/properties";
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

/** Markdown link target for a file next to the note. */
function linkTarget(name: string): string {
  return encodeURI(name).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"));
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
  const fromNote = path.posix.relative(path.posix.dirname(notePath), pdfPath);
  return `---
type: ${LIBRARY_ITEM_TYPE}
source: ${yamlString(pdfPath)}
added: ${added}
---

# ${title}

[Open PDF](${linkTarget(fromNote)})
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

/** Writes a companion note beside a PDF that is already in the Vault. */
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

/**
 * Finds the companion note for a PDF: first by exact `source`, then by a
 * library-item note whose source has the same file name (the PDF moved
 * outside Copper).
 */
export function findLibraryNote(
  dbPath: string,
  pdfPath: string,
): string | null {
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
    const exact = rows.find((row) => row.source === pdfPath);
    if (exact) return exact.path;
    const name = path.posix.basename(pdfPath).toLowerCase();
    const byName = rows.filter(
      (row) =>
        typeof row.source === "string" &&
        path.posix.basename(row.source).toLowerCase() === name,
    );
    return byName.length === 1 ? (byName[0]?.path ?? null) : null;
  } finally {
    db.close();
  }
}

/**
 * Keeps a companion note's `source` pointing at its PDF after a rename
 * through Copper. Failures are ignored: the file-name fallback in
 * `findLibraryNote` still finds the note.
 */
export function followLibraryRename(
  root: string,
  dbPath: string,
  from: string,
  to: string,
): void {
  if (!/\.pdf$/i.test(from) || !/\.pdf$/i.test(to)) return;
  try {
    const notePath = findLibraryNote(dbPath, from);
    if (!notePath) return;
    updateProperties(root, notePath, { source: to });
    indexFilePath(dbPath, root, notePath);
  } catch {
    // The rename itself succeeded; the note can be found again later.
  }
}
