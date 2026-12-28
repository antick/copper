import fs from "node:fs";
import path from "node:path";
import {
  MAX_PASTED_IMAGE_BYTES,
  PASTED_IMAGE_TOO_LARGE,
} from "../../../shared/pasted-image";
import { validateAttachmentFolder } from "../../../src/lib/copper/attachment-folder";
import { CopperError } from "../errors";
import { assertUnlocked } from "../locks";
import { resolveInVault, toPosix } from "../path";
import { classifyKnownName, validateImageSignature } from "./classification";

export function importAttachment(
  root: string,
  attachmentFolder: string,
  source: string,
): string {
  if (!fs.existsSync(source) || !fs.statSync(source).isFile()) {
    throw CopperError.invalid("Dropped path is not a file");
  }
  const parsed = path.parse(path.basename(source) || "attachment");
  return addToFolder(
    root,
    attachmentFolder,
    parsed.name || "attachment",
    parsed.ext,
    fs.statSync(source).size,
    () => fs.readFileSync(source),
    (destination) =>
      fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL),
  );
}

/** A file of the folder with exactly these contents. */
function sameFile(
  directory: string,
  extension: string,
  size: number,
  contents: () => Buffer,
): string | undefined {
  if (size > MAX_PASTED_IMAGE_BYTES) return undefined;
  let bytes: Buffer | undefined;
  return fs.readdirSync(directory).find((name) => {
    if (path.extname(name).toLowerCase() !== extension.toLowerCase())
      return false;
    const file = path.join(directory, name);
    const metadata = fs.lstatSync(file);
    if (!metadata.isFile() || metadata.size !== size) return false;
    bytes ??= contents();
    return bytes.equals(fs.readFileSync(file));
  });
}

/**
 * Writes a new file under a free name and returns its Vault path. A file that
 * is already in the folder is used again.
 */
export function addToFolder(
  root: string,
  attachmentFolder: string,
  stem: string,
  extension: string,
  size: number,
  contents: () => Buffer,
  write: (destination: string) => void,
  /** Tells about a file that was not there before. */
  onAdded?: (path: string) => void,
): string {
  const validation = validateAttachmentFolder(attachmentFolder);
  if (!validation.valid) {
    throw CopperError.invalid(validation.message);
  }
  const folder = validation.folder;
  const destDir = resolveInVault(root, folder);
  if (!fs.existsSync(destDir)) {
    assertUnlocked(destDir);
    fs.mkdirSync(destDir, { recursive: true });
  }
  const known = sameFile(destDir, extension, size, contents);
  if (known) return toPosix(path.join(folder, known));
  for (let n = 1; ; n += 1) {
    const name = `${stem}${n === 1 ? "" : `-${n}`}${extension}`;
    const relative = toPosix(path.join(folder, name));
    const destination = path.join(destDir, name);
    // Reserve the name during the copy: a dangling link is also a collision.
    try {
      if (fs.lstatSync(destination)) continue;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    assertUnlocked(resolveInVault(root, relative));
    try {
      write(destination);
      onAdded?.(relative);
      return relative;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

/** Text that is safe in a file name on every system. It can be empty. */
export function safeStem(text: string, unsafe = '<>:"|?*'): string {
  return [...text]
    .map((character) =>
      character.charCodeAt(0) < 32 || unsafe.includes(character)
        ? " "
        : character,
    )
    .join("")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 80)
    .trim();
}

const IMAGE_NAMES = ["a.png", "a.jpg", "a.gif", "a.webp", "a.bmp"];

/**
 * Saves an image from the clipboard. Its contents decide the file type, so a
 * wrong name can't put another kind of file in the Vault.
 */
export function savePastedImage(
  root: string,
  attachmentFolder: string,
  name: string,
  data: string,
  onAdded?: (path: string) => void,
): string {
  const bytes = Buffer.from(data, "base64");
  if (bytes.length > MAX_PASTED_IMAGE_BYTES)
    throw CopperError.invalid(PASTED_IMAGE_TOO_LARGE);
  const type = IMAGE_NAMES.find((sample) => {
    const classification = classifyKnownName(sample);
    if (!classification) return false;
    try {
      validateImageSignature(classification, bytes);
      return true;
    } catch {
      return false;
    }
  });
  if (!type)
    throw CopperError.invalid(
      "Copper can paste PNG, JPEG, GIF, WebP and BMP images.",
    );
  const stem = safeStem(
    path.parse(path.basename(name.replaceAll("\\", "/"))).name,
  );
  return addToFolder(
    root,
    attachmentFolder,
    stem || "pasted-image",
    path.extname(type),
    bytes.length,
    () => bytes,
    (destination) => fs.writeFileSync(destination, bytes, { flag: "wx" }),
    onAdded,
  );
}
