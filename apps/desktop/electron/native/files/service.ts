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
import { atomicWrite } from "../atomic-write";
import { ARCHIVE_DIR, MAX_SUPPORTED_FILE_SIZE } from "../constants";
import { CopperError } from "../errors";
import { normalizeRelative, resolveInVault, toPosix } from "../path";
import { assertNoActiveTaskIdentityCollision } from "../tasks/restore-identity";
import {
  classifyFile,
  classifyKnownName,
  type FileClassification,
  isTextKind,
  maxFileSize,
  validateImageSignature,
  validatePdfSignature,
  validateTextBytes,
} from "./classification";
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
  fs.mkdirSync(absolute, { recursive: true });
  return toPosix(relative);
}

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
  const contents = validateTextBytes(bytes);
  const posix = toPosix(relative);
  return [contents, revisionFromPath(absolute, posix, bytes)];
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
  atomicWrite(absolute, contents, () => {
    if (
      expectedHash !== undefined &&
      revisionFromPath(absolute, toPosix(relative)).hash !== expectedHash
    ) {
      throw new CopperError(DOCUMENT_CONFLICT_CODE, DOCUMENT_CONFLICT_MESSAGE);
    }
  });
  return revisionFromPath(
    absolute,
    toPosix(relative),
    Buffer.from(contents, "utf8"),
  );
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
  const toAbs = resolveInVault(root, toRel);
  if (fs.existsSync(toAbs)) {
    throw CopperError.invalid("Destination already exists");
  }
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
  await trashBackend(absolute);
}
