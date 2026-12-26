import fs from "node:fs";
import path from "node:path";
import {
  type FileKind,
  fileExtension,
  isTextKind,
  kindOfName,
  mimeTypeOf,
} from "../../../shared/file-kinds";
import { MAX_PDF_FILE_SIZE, MAX_SUPPORTED_FILE_SIZE } from "../constants";
import { CopperError } from "../errors";

export { type FileKind, isTextKind };

export interface FileClassification {
  kind: FileKind;
  typeLabel: string;
  mimeType?: string;
}

export function isHiddenName(name: string): boolean {
  return name.startsWith(".");
}

/** Largest file size allowed for a kind. */
export function maxFileSize(kind: FileKind | undefined): number {
  // Sound and video are played in parts and never read as a whole.
  if (kind === "audio" || kind === "video") return Number.POSITIVE_INFINITY;
  return kind === "pdf" ? MAX_PDF_FILE_SIZE : MAX_SUPPORTED_FILE_SIZE;
}

export function classifyKnownName(
  name: string,
): FileClassification | undefined {
  const kind = isHiddenName(name) ? undefined : kindOfName(name);
  if (!kind) return undefined;
  const mimeType = mimeTypeOf(name);
  return {
    kind,
    typeLabel: fileExtension(name).toUpperCase(),
    ...(mimeType ? { mimeType } : {}),
  };
}

export function classifyFile(filePath: string): FileClassification | undefined {
  const metadata = fs.statSync(filePath);
  const name = path.basename(filePath);
  if (!metadata.isFile() || isHiddenName(name)) {
    return undefined;
  }
  const known = classifyKnownName(name);
  if (metadata.size > maxFileSize(known?.kind)) {
    return undefined;
  }
  if (known) {
    return known;
  }
  if (path.extname(name)) {
    return undefined;
  }
  const bytes = fs.readFileSync(filePath);
  if (bytes.includes(0) || !isUtf8(bytes)) {
    return undefined;
  }
  return { kind: "text", typeLabel: "TXT" };
}

export function validateTextBytes(bytes: Buffer): string {
  if (bytes.includes(0)) {
    throw CopperError.invalid(
      "Text files containing NUL bytes are not supported",
    );
  }
  if (!isUtf8(bytes)) {
    throw CopperError.invalid("Only UTF-8 text files are supported");
  }
  return bytes.toString("utf8");
}

export function validateImageSignature(
  classification: FileClassification,
  bytes: Buffer,
): void {
  const valid =
    (classification.mimeType === "image/png" &&
      bytes
        .subarray(0, 8)
        .equals(
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        )) ||
    (classification.mimeType === "image/jpeg" &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff) ||
    (classification.mimeType === "image/gif" &&
      (bytes.subarray(0, 6).equals(Buffer.from("GIF87a")) ||
        bytes.subarray(0, 6).equals(Buffer.from("GIF89a")))) ||
    (classification.mimeType === "image/webp" &&
      bytes.length >= 12 &&
      bytes.subarray(0, 4).equals(Buffer.from("RIFF")) &&
      bytes.subarray(8, 12).equals(Buffer.from("WEBP"))) ||
    (classification.mimeType === "image/bmp" &&
      bytes.subarray(0, 2).equals(Buffer.from("BM"))) ||
    (classification.mimeType === "image/avif" &&
      /^ftypavi[fs]$/.test(bytes.subarray(4, 12).toString("latin1"))) ||
    (classification.mimeType === "image/svg+xml" &&
      /<svg[\s>]/i.test(bytes.subarray(0, 64 * 1024).toString("utf8")));
  if (!valid) {
    throw CopperError.invalid(
      "Image contents do not match the supported file type",
    );
  }
}

/** PDF readers accept the `%PDF-` header anywhere in the first 1 KiB. */
export function validatePdfSignature(bytes: Buffer): void {
  if (bytes.subarray(0, 1024).indexOf("%PDF-") < 0) {
    throw CopperError.invalid("File contents are not a PDF");
  }
}

export function isUtf8(bytes: Buffer): boolean {
  try {
    const decoded = bytes.toString("utf8");
    return Buffer.from(decoded, "utf8").equals(bytes);
  } catch {
    return false;
  }
}
