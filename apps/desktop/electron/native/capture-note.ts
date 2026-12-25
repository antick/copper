import fs from "node:fs";
import path from "node:path";
import { noteFileName } from "../../shared/note-file-name";
import { CopperError } from "./errors";
import { createFile } from "./files/service";
import { indexFilePath } from "./index/indexer";
import { resolveInVault } from "./path";

const INBOX = "Inbox";
const MAX_BYTES = 1024 * 1024;

/**
 * Saves captured text as a new note called after its first line. It goes to
 * the Inbox folder when the Vault has one. An existing note never changes.
 */
export function captureNote(
  root: string,
  dbPath: string,
  body: string,
): string {
  if (!body.trim()) throw CopperError.invalid("There is no text to save");
  if (Buffer.byteLength(body, "utf8") > MAX_BYTES)
    throw CopperError.invalid("The text is too long");
  const names = fs.readdirSync(root, { withFileTypes: true });
  const inbox = names.some(
    (entry) => entry.isDirectory() && entry.name === INBOX,
  );
  const folder = inbox ? INBOX : "";
  const taken = new Set(fs.readdirSync(resolveInVault(root, folder || ".")));
  const line =
    body
      .split("\n")
      .find((text) => text.trim())
      ?.replace(
        /^\s*(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)/,
        "",
      )
      .trim() ?? "";
  const relative = path.posix.join(folder, noteFileName(line, taken));
  const created = createFile(root, relative, `${body.trimEnd()}\n`);
  indexFilePath(dbPath, root, created);
  return created;
}
