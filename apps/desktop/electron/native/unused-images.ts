import fs from "node:fs";
import path from "node:path";
import type { UnusedImage } from "../../shared/unused-image";
import { MAX_SUPPORTED_FILE_SIZE, SKIP_DIR_NAMES } from "./constants";
import { trashPath } from "./files/service";
import { toPosix } from "./path";

const IMAGE = /\.(?:png|jpe?g|gif|webp|avif|bmp|svg)$/i;
const TEXT =
  /\.(?:md|markdown|mdx|txt|text|canvas|excalidraw|html?|css|json|ya?ml|csv|tsv|xml)$/i;
const IMAGE_END = /\.(?:png|jpe?g|gif|webp|avif|bmp|svg)(?![a-z\d])/gi;
const LONGEST_NAME = 255;

function* walk(directory: string, managed = false): Generator<string> {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    // Issues and Journal entries use images too.
    const own = managed || entry.name === ".copper";
    if ((entry.name.startsWith(".") && !own) || SKIP_DIR_NAMES.has(entry.name))
      continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(absolute, own);
    else if (entry.isFile()) yield absolute;
  }
}

/** Takes the names of images that a text mentions out of a set. */
function dropMentioned(text: string, names: Set<string>) {
  for (const match of text.matchAll(IMAGE_END)) {
    const end = match.index + match[0].length;
    const line = text.lastIndexOf("\n", match.index) + 1;
    const written = text.slice(Math.max(line, end - LONGEST_NAME * 3), end);
    const forms = [written];
    // Addresses write spaces and other letters as `%20`.
    for (const part of [written, written.slice(written.indexOf("%"))])
      try {
        forms.push(decodeURIComponent(part));
      } catch {
        // A stray percent sign is part of a name.
      }
    for (const form of forms) {
      const lower = form.toLowerCase();
      for (
        let start = lower.length - 1;
        start >= Math.max(0, lower.length - LONGEST_NAME);
        start--
      )
        names.delete(lower.slice(start));
    }
  }
}

/**
 * Images that no note, board, sketch, Journal entry or issue names. An image
 * counts as used when its file name is written anywhere, so one that shares
 * its name with a used image is kept.
 */
export function unusedImages(root: string): UnusedImage[] {
  const images: { absolute: string; name: string }[] = [];
  const texts: string[] = [];
  for (const absolute of walk(root)) {
    if (IMAGE.test(absolute))
      images.push({
        absolute,
        name: path.basename(absolute).toLowerCase(),
      });
    else if (TEXT.test(absolute)) texts.push(absolute);
  }
  const names = new Set(images.map(({ name }) => name));
  for (const file of texts) {
    if (!names.size) break;
    if (fs.statSync(file).size > MAX_SUPPORTED_FILE_SIZE)
      throw new Error(
        `${path.basename(file)} is too large to check, so no image is listed.`,
      );
    dropMentioned(fs.readFileSync(file, "utf8"), names);
  }
  return images
    .filter(({ name }) => names.has(name))
    .map(({ absolute }) => ({
      path: toPosix(path.relative(root, absolute)),
      size: fs.statSync(absolute).size,
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

/** Moves images to the Trash, except those that something uses by now. */
export async function trashUnusedImages(
  root: string,
  chosen: readonly string[],
  trash: (absolute: string) => Promise<void>,
): Promise<{ trashed: string[]; kept: string[] }> {
  const unused = new Set(unusedImages(root).map((image) => image.path));
  const trashed: string[] = [];
  const kept: string[] = [];
  for (const image of chosen) {
    if (!unused.has(image)) {
      kept.push(image);
      continue;
    }
    await trashPath(root, image, trash);
    trashed.push(image);
  }
  return { trashed, kept };
}
