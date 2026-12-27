import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { atomicWrite } from "./atomic-write";
import { MAX_SUPPORTED_FILE_SIZE } from "./constants";
import {
  classifyFile,
  validateImageSignature,
  validateTextBytes,
} from "./files/classification";
import { revisionFromPath } from "./files/revision";
import { keepForm, plainForm } from "./text-form";

const markdown = /\.(md|markdown)$/i;
export function launchFiles(args: string[], cwd: string) {
  const files: string[] = [];
  for (let arg of args) {
    if (arg.startsWith("-")) continue;
    if (/^file:/i.test(arg)) {
      try {
        const url = new URL(arg);
        if (url.host) continue;
        arg = fileURLToPath(url);
      } catch {
        continue;
      }
    }
    if (markdown.test(arg) && !arg.includes("://"))
      files.push(path.resolve(cwd, arg));
  }
  return files;
}

function readBytes(file: string) {
  const stat = fs.lstatSync(file);
  if (
    !stat.isFile() ||
    stat.size > MAX_SUPPORTED_FILE_SIZE ||
    fs.realpathSync(file) !== file
  )
    throw Error("Expected a regular file up to 25 MiB");
  return fs.readFileSync(file);
}
export function readDocument(file: string) {
  if (!markdown.test(file)) throw Error("Choose a Markdown file");
  const bytes = readBytes(file);
  return {
    name: path.basename(file),
    text: plainForm(validateTextBytes(bytes)),
    hash: revisionFromPath(file, file, bytes).hash,
  };
}
export function saveDocument(file: string, hash: string, text: string) {
  if (
    typeof text !== "string" ||
    text.includes("\0") ||
    Buffer.byteLength(text) > MAX_SUPPORTED_FILE_SIZE
  )
    throw Error("Invalid or oversized document");
  function check() {
    if (readDocument(file).hash !== hash)
      throw Error("File changed on disk. Copy your draft before reloading.");
  }
  check();
  if (readDocument(file).text !== text)
    atomicWrite(
      file,
      keepForm(validateTextBytes(readBytes(file)), text),
      check,
    );
  return readDocument(file);
}
export function relativeAsset(file: string, ref: string, image: boolean) {
  const base = path.dirname(file);
  const name = decodeURIComponent(ref.split(/[?#]/)[0]);
  if (
    !name ||
    /[:\\]/.test(name) ||
    path.isAbsolute(name) ||
    name.split("/").some((part) => part.startsWith(".") && part !== ".")
  )
    throw Error("Choose a file in this folder");
  const target = path.resolve(base, name);
  if (
    fs.realpathSync(target) !== target ||
    !target.startsWith(base.endsWith(path.sep) ? base : base + path.sep)
  )
    throw Error("Invalid local link");
  if (!image) {
    if (!markdown.test(target))
      throw Error("Only Markdown links are supported");
    return target;
  }
  const type = classifyFile(target);
  if (type?.kind !== "image") throw Error("Unsupported image");
  const bytes = readBytes(target);
  validateImageSignature(type, bytes);
  return `data:${type.mimeType};base64,${bytes.toString("base64")}`;
}
