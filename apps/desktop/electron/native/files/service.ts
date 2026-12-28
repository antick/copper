import fs from "node:fs";
import path from "node:path";
import {
  DOCUMENT_CONFLICT_CODE,
  DOCUMENT_CONFLICT_MESSAGE,
} from "../../../shared/document-save";
import {
  isArchivedTaskPath,
  isTaskSourcePath,
  TASK_ARCHIVE_DIR,
  TASKS_DIR,
} from "../../../shared/task-paths";
import type { TextEncodingId } from "../../../shared/text-encoding";
import { atomicWrite } from "../atomic-write";
import { ARCHIVE_DIR, MAX_SUPPORTED_FILE_SIZE } from "../constants";
import { CopperError } from "../errors";
import { assertMovable, assertUnlocked } from "../locks";
import { normalizeRelative, resolveInVault, toPosix } from "../path";
import { assertNoActiveTaskIdentityCollision } from "../tasks/restore-identity";
import { keepForm, plainForm } from "../text-form";
import {
  classifyFile,
  classifyKnownName,
  type FileClassification,
  isTextKind,
  isUtf8,
  maxFileSize,
  validateImageSignature,
  validatePdfSignature,
  validateTextBytes,
} from "./classification";
import { decodeText, guessEncoding } from "./encoding";
import { type DiskRevision, revisionFromPath } from "./revision";

export interface BinaryFileMetadata {
  mimeType: string;
  size: number;
}

function isArchiveRoot(relative: string): boolean {
  return relative === ARCHIVE_DIR;
}

function isArchived(relative: string): boolean {
  return (
    relative === ARCHIVE_DIR ||
    relative.startsWith(`${ARCHIVE_DIR}/`) ||
    isArchivedTaskPath(relative)
  );
}

function rejectReservedArchiveCreation(relative: string): void {
  if (isArchived(relative)) {
    throw CopperError.invalid("Archive is a reserved Vault directory");
  }
}

function supportedExistingFile(
  root: string,
  relativeInput: string,
): { relative: string; absolute: string; classification: FileClassification } {
  const relative = normalizeRelative(relativeInput);
  if (!relative) {
    throw CopperError.invalid("A file path is required");
  }
  const absolute = resolveInVault(root, relative);
  if (!fs.existsSync(absolute)) {
    throw CopperError.notFound("Vault file does not exist");
  }
  const metadata = fs.statSync(absolute);
  if (!metadata.isFile()) {
    throw CopperError.invalid("Requested path is not a regular file");
  }
  const limit = maxFileSize(classifyKnownName(path.basename(absolute))?.kind);
  if (metadata.size > limit) {
    throw CopperError.invalid(
      `File exceeds the ${limit / 1024 / 1024} MiB supported-file limit`,
    );
  }
  const classification = classifyFile(absolute);
  if (!classification) {
    throw CopperError.invalid("Unsupported or unsafe file type");
  }
  return { relative, absolute, classification };
}

function moveWithoutOverwrite(
  root: string,
  source: string,
  destinationRel: string,
): string {
  const destination = resolveInVault(root, toPosix(destinationRel));
  if (fs.existsSync(destination)) {
    throw CopperError.invalid("Archive destination already exists");
  }
  assertMovable(source);
  assertUnlocked(destination);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.renameSync(source, destination);
  return toPosix(destinationRel);
}

export function createFile(
  root: string,
  relativeInput: string,
  contents: string,
): string {
  const relative = normalizeRelative(relativeInput);
  rejectReservedArchiveCreation(relative);
  const absolute = resolveInVault(root, relative);
  if (fs.existsSync(absolute)) {
    throw CopperError.invalid("File already exists");
  }
  if (Buffer.byteLength(contents, "utf8") > MAX_SUPPORTED_FILE_SIZE) {
    throw CopperError.invalid("File exceeds the 25 MiB supported-file limit");
  }
  atomicWrite(absolute, contents);
  return toPosix(relative);
}

export function createFolder(root: string, relativeInput: string): string {
  const relative = normalizeRelative(relativeInput);
  rejectReservedArchiveCreation(relative);
  const absolute = resolveInVault(root, relative);
  if (fs.statSync(absolute, { throwIfNoEntry: false })?.isDirectory())
    return toPosix(relative);
  assertUnlocked(absolute);
  fs.mkdirSync(absolute, { recursive: true });
  return toPosix(relative);
}

/** Reads UTF-8 text with plain line endings. Saving restores the file's own. */
export function readFile(
  root: string,
  relativeInput: string,
): [string, DiskRevision] {
  const { relative, absolute, classification } = supportedExistingFile(
    root,
    relativeInput,
  );
  if (!isTextKind(classification.kind)) {
    throw CopperError.invalid(
      "Images and PDFs must be opened with their viewers",
    );
  }
  const bytes = fs.readFileSync(absolute);
  const contents = plainForm(validateTextBytes(bytes));
  const posix = toPosix(relative);
  return [contents, revisionFromPath(absolute, posix, bytes)];
}

/**
 * Reads text for the editor, with plain line endings. A file that is not UTF-8
 * is decoded, and its revision names the encoding so nothing saves over it.
 */
export function readText(
  root: string,
  relativeInput: string,
  encoding?: TextEncodingId,
): [string, DiskRevision & { encoding?: TextEncodingId }] {
  const { relative, absolute, classification } = supportedExistingFile(
    root,
    relativeInput,
  );
  if (!isTextKind(classification.kind)) {
    throw CopperError.invalid(
      "Images and PDFs must be opened with their viewers",
    );
  }
  const bytes = fs.readFileSync(absolute);
  const revision = revisionFromPath(absolute, toPosix(relative), bytes);
  if (isUtf8(bytes)) return [plainForm(validateTextBytes(bytes)), revision];
  const used = encoding ?? guessEncoding(bytes);
  return [plainForm(decodeText(bytes, used)), { ...revision, encoding: used }];
}

/** Writes a file in another encoding again as UTF-8. */
export function convertToUtf8(
  root: string,
  relativeInput: string,
  encoding: TextEncodingId,
  expectedHash: string,
): DiskRevision {
  const { relative, absolute } = supportedExistingFile(root, relativeInput);
  const bytes = fs.readFileSync(absolute);
  const text = decodeText(bytes, encoding);
  atomicWrite(absolute, text, () => {
    if (revisionFromPath(absolute, relative).hash !== expectedHash)
      throw new CopperError(DOCUMENT_CONFLICT_CODE, DOCUMENT_CONFLICT_MESSAGE);
    beforeOverwrite?.(root, toPosix(relative), bytes, text, "encoding");
  });
  return revisionFromPath(absolute, toPosix(relative));
}

export function binaryMetadata(
  root: string,
  relativeInput: string,
): BinaryFileMetadata {
  const { absolute, classification } = supportedExistingFile(
    root,
    relativeInput,
  );
  const bytes = readBinaryBytes(absolute, classification);
  if (!classification.mimeType) {
    throw CopperError.invalid("Requested file is not a supported image");
  }
  return { mimeType: classification.mimeType, size: bytes.length };
}

export function readBinaryFile(root: string, relativeInput: string): Buffer {
  const { absolute, classification } = supportedExistingFile(
    root,
    relativeInput,
  );
  return readBinaryBytes(absolute, classification);
}

function readBinaryBytes(
  absolute: string,
  classification: FileClassification,
): Buffer {
  if (classification.kind !== "image" && classification.kind !== "pdf") {
    throw CopperError.invalid("Requested file is not a supported image or PDF");
  }
  const bytes = fs.readFileSync(absolute);
  if (classification.kind === "pdf") validatePdfSignature(bytes);
  else validateImageSignature(classification, bytes);
  return bytes;
}

export function saveFile(
  root: string,
  relativeInput: string,
  contents: string,
  expectedHash?: string,
): DiskRevision {
  const { relative, absolute, classification } = supportedExistingFile(
    root,
    relativeInput,
  );
  if (!isTextKind(classification.kind)) {
    throw CopperError.invalid("Images and PDFs are read-only");
  }
  if (Buffer.byteLength(contents, "utf8") > MAX_SUPPORTED_FILE_SIZE) {
    throw CopperError.invalid("File exceeds the 25 MiB supported-file limit");
  }
  const previous = fs.readFileSync(absolute);
  const written = keepForm(validateTextBytes(previous), contents);
  atomicWrite(absolute, written, () => {
    if (
      expectedHash !== undefined &&
      revisionFromPath(absolute, toPosix(relative)).hash !== expectedHash
    ) {
      throw new CopperError(DOCUMENT_CONFLICT_CODE, DOCUMENT_CONFLICT_MESSAGE);
    }
    beforeOverwrite?.(root, toPosix(relative), previous, written);
  });
  return revisionFromPath(
    absolute,
    toPosix(relative),
    Buffer.from(written, "utf8"),
  );
}

type OverwriteHook = (
  root: string,
  relative: string,
  previous: Buffer,
  next: string,
  reason?: "encoding",
) => void;
let beforeOverwrite: OverwriteHook | undefined;

/** Hears of each file that is about to change, with what it says now. */
export function onBeforeOverwrite(hook: OverwriteHook | undefined): void {
  beforeOverwrite = hook;
}

/**
 * True when both names lead to one entry, as `plan.md` and `Plan.md` do on
 * disks that ignore letter case.
 */
function isSameEntry(from: string, to: string): boolean {
  return (
    from.toLowerCase() === to.toLowerCase() &&
    !fs.lstatSync(to).isSymbolicLink() &&
    fs.realpathSync.native(from) === fs.realpathSync.native(to)
  );
}

/** Copies a file beside itself under a free name. */
export function duplicateFile(root: string, relativeInput: string): string {
  const relative = normalizeRelative(relativeInput);
  const absolute = resolveInVault(root, relative);
  if (!fs.statSync(absolute, { throwIfNoEntry: false })?.isFile())
    throw CopperError.notFound("Vault file does not exist");
  const folder = path.posix.dirname(relative);
  const name = path.posix.basename(relative);
  const extension = /(\.excalidraw)?\.[^.]+$/i.exec(name)?.[0] ?? "";
  const stem = name.slice(0, name.length - extension.length);
  for (let n = 1; ; n += 1) {
    const copy = path.posix.join(
      folder,
      `${stem} copy${n === 1 ? "" : ` ${n}`}${extension}`,
    );
    const target = resolveInVault(root, copy);
    if (fs.existsSync(target)) continue;
    assertUnlocked(target);
    try {
      fs.copyFileSync(absolute, target, fs.constants.COPYFILE_EXCL);
      return copy;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

export function renamePath(root: string, from: string, to: string): string {
  const fromRel = normalizeRelative(from);
  const toRel = normalizeRelative(to);
  if (isArchiveRoot(fromRel) || isArchiveRoot(toRel)) {
    throw CopperError.invalid("Archive is a reserved Vault directory");
  }
  if (isArchived(fromRel) !== isArchived(toRel)) {
    throw CopperError.invalid(
      "Use Archive or Restore to move notes across the Archive boundary",
    );
  }
  const fromAbs = resolveInVault(root, fromRel);
  if (!fs.existsSync(fromAbs)) {
    throw CopperError.notFound("Vault item does not exist");
  }
  // Resolving the new name could give back the old one's letter case.
  const toAbs = path.join(
    resolveInVault(root, path.posix.dirname(toRel)),
    path.posix.basename(toRel),
  );
  if (
    fs.lstatSync(toAbs, { throwIfNoEntry: false }) &&
    !isSameEntry(fromAbs, toAbs)
  ) {
    throw CopperError.invalid("Destination already exists");
  }
  assertMovable(fromAbs);
  assertUnlocked(toAbs);
  fs.mkdirSync(path.dirname(toAbs), { recursive: true });
  fs.renameSync(fromAbs, toAbs);
  return toPosix(toRel);
}

export function archiveFile(root: string, relativeInput: string): string {
  const { relative, absolute, classification } = supportedExistingFile(
    root,
    relativeInput,
  );
  if (classification.kind !== "markdown") {
    throw CopperError.invalid("Only Markdown notes can be archived");
  }
  if (isArchived(relative)) {
    throw CopperError.invalid("Note is already archived");
  }
  const destination = isTaskSourcePath(relative)
    ? relative.replace(`${TASKS_DIR}/`, `${TASK_ARCHIVE_DIR}/`)
    : `${ARCHIVE_DIR}/${relative}`;
  return moveWithoutOverwrite(root, absolute, destination);
}

export function restoreFile(root: string, relativeInput: string): string {
  const { relative, absolute, classification } = supportedExistingFile(
    root,
    relativeInput,
  );
  if (classification.kind !== "markdown") {
    throw CopperError.invalid("Only Markdown notes can be restored");
  }
  if (!isArchived(relative)) {
    throw CopperError.invalid("Note is not in Archive");
  }
  const destination = isArchivedTaskPath(relative)
    ? relative.replace(`${TASK_ARCHIVE_DIR}/`, `${TASKS_DIR}/`)
    : relative.slice(ARCHIVE_DIR.length).replace(/^\/+/, "");
  if (!destination) {
    throw CopperError.invalid("Invalid Archive path");
  }
  assertNoActiveTaskIdentityCollision(root, relative, absolute, destination);
  return moveWithoutOverwrite(root, absolute, destination);
}

export async function trashPath(
  root: string,
  relativeInput: string,
  trashBackend: (absolute: string) => Promise<void>,
): Promise<void> {
  const relative = normalizeRelative(relativeInput);
  if (!relative || isArchiveRoot(relative)) {
    throw CopperError.invalid(
      "The Vault root and reserved Archive cannot be trashed",
    );
  }
  const absolute = resolveInVault(root, relative);
  if (!fs.existsSync(absolute)) {
    throw CopperError.notFound("Vault item does not exist");
  }
  assertMovable(absolute);
  await trashBackend(absolute);
}

/** The Trash inside a Vault, for disks where the system has none. */
export const VAULT_TRASH = ".trash";

/** Moves an item to the Vault's own Trash and returns its new place. */
export function moveToVaultTrash(root: string, absolute: string): string {
  assertMovable(absolute);
  const base = resolveInVault(root, "");
  const relative = toPosix(path.relative(base, absolute));
  const { dir, name, ext } = path.posix.parse(relative);
  for (let number = 1; ; number++) {
    const place = path.posix.join(
      VAULT_TRASH,
      dir,
      `${name}${number > 1 ? ` ${number}` : ""}${ext}`,
    );
    const target = resolveInVault(root, place);
    if (fs.lstatSync(target, { throwIfNoEntry: false })) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.renameSync(absolute, target);
    return place;
  }
}
