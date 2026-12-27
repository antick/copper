import fs from "node:fs";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import MarkdownIt from "markdown-it";
import type { UnusedImage } from "../../shared/unused-image";
import { SKIP_DIR_NAMES } from "./constants";
import { trashPath } from "./files/service";
import { isLocked } from "./locks";
import { toPosix } from "./path";

const IMAGE = /\.(?:png|jpe?g|gif|webp|avif|bmp|svg)$/i;
const TEXT =
  /\.(?:md|markdown|mdx|txt|text|canvas|excalidraw|html?|css|json|ya?ml|csv|tsv|xml)$/i;
const IMAGE_END = /\.(?:png|jpe?g|gif|webp|avif|bmp|svg)(?![a-z\d])/gi;
const LONGEST_NAME = 255;
/** Characters that a name can take when some are written as `%20`. */
const LONGEST_WRITTEN = LONGEST_NAME * 3;
const READ_BYTES = 4 * 1024 * 1024;

/** One form for each name: letters with accents can be stored in two ways. */
const comparable = (name: string) => name.normalize("NFC").toLowerCase();
/** Reads `\_` and `&amp;` as Markdown does. */
const { unescapeAll } = new MarkdownIt().utils;
/** Boards are JSON, which can write a letter as `\u00e9`. */
const readJsonLetters = (text: string) =>
  text.replace(/\\u([\da-f]{4})/gi, (_, code: string) =>
    String.fromCharCode(Number.parseInt(code, 16)),
  );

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
    // Cut first: a whole export can be one line, which is slow to go back in.
    const before = text.slice(Math.max(0, end - LONGEST_WRITTEN), end);
    const written = before.slice(before.lastIndexOf("\n") + 1);
    const plain = readJsonLetters(written);
    const once = unescapeAll(plain);
    // Text on a board is Markdown in JSON, so its marks are escaped twice.
    const forms = [...new Set([written, plain, once, unescapeAll(once)])];
    // Addresses write spaces and other letters as `%20`.
    for (const part of forms.flatMap((form) =>
      form.includes("%") ? [form, form.slice(form.indexOf("%"))] : [],
    ))
      try {
        forms.push(decodeURIComponent(part));
      } catch {
        // A stray percent sign is part of a name.
      }
    for (const form of forms) {
      const lower = comparable(form);
      for (
        let start = lower.length - 1;
        start >= Math.max(0, lower.length - LONGEST_NAME);
        start--
      )
        names.delete(lower.slice(start));
    }
  }
}

/** Reads a file in parts, so that its size does not matter. */
function dropMentionedIn(file: string, names: Set<string>) {
  const handle = fs.openSync(file, "r");
  try {
    const bytes = Buffer.allocUnsafe(READ_BYTES);
    const decoder = new StringDecoder("utf8");
    let rest = "";
    for (;;) {
      const read = fs.readSync(handle, bytes, 0, READ_BYTES, null);
      const text =
        rest + (read ? decoder.write(bytes.subarray(0, read)) : decoder.end());
      dropMentioned(text, names);
      if (!read || !names.size) return;
      // A name can start in one part and end in the next.
      rest = text.slice(-LONGEST_WRITTEN * 2);
    }
  } finally {
    fs.closeSync(handle);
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
        name: comparable(path.basename(absolute)),
      });
    else if (TEXT.test(absolute)) texts.push(absolute);
  }
  const names = new Set(images.map(({ name }) => name));
  for (const file of texts) {
    if (!names.size) break;
    dropMentionedIn(file, names);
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
): Promise<{ trashed: string[]; kept: string[]; locked: string[] }> {
  const unused = new Set(unusedImages(root).map((image) => image.path));
  const trashed: string[] = [];
  const kept: string[] = [];
  const locked: string[] = [];
  for (const image of chosen) {
    if (!unused.has(image)) {
      kept.push(image);
      continue;
    }
    if (isLocked(root, image)) {
      locked.push(image);
      continue;
    }
    await trashPath(root, image, trash);
    trashed.push(image);
  }
  return { trashed, kept, locked };
}
