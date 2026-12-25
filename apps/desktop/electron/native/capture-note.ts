import fs from "node:fs";
import path from "node:path";
import { noteFileName } from "../../shared/note-file-name";
import { CopperError } from "./errors";
import { createFile } from "./files/service";
import { indexFilePath } from "./index/indexer";
import { normalizeRelative, resolveInVault } from "./path";

const INBOX = "Inbox";
const MAX_BYTES = 1024 * 1024;

/** Keeps out of the folders that Copper and other tools hold for themselves. */
export function newFileFolder(input: string): string {
  const folder = normalizeRelative(input);
  if (folder.split("/").some((part) => part.startsWith(".")))
    throw CopperError.invalid("Files can’t be added to a hidden folder");
  return folder;
}

export function namesIn(root: string, folder: string): Set<string> {
  const absolute = resolveInVault(root, folder || ".");
  return new Set(fs.existsSync(absolute) ? fs.readdirSync(absolute) : []);
}

/**
 * Saves captured text as a new note called after its title or first line. It
 * goes to the Inbox folder when the Vault has one and no other is named. An
 * existing note never changes.
 */
export function captureNote(
  root: string,
  dbPath: string,
  body: string,
  { title, folder: wanted }: { title?: string; folder?: string } = {},
): string {
  if (!body.trim() && !title)
    throw CopperError.invalid("There is no text to save");
  if (Buffer.byteLength(body, "utf8") > MAX_BYTES)
    throw CopperError.invalid("The text is too long");
  const inbox = fs
    .readdirSync(root, { withFileTypes: true })
    .some((entry) => entry.isDirectory() && entry.name === INBOX);
  const folder =
    wanted === undefined ? (inbox ? INBOX : "") : newFileFolder(wanted);
  const line =
    body
      .split("\n")
      .find((text) => text.trim())
      ?.replace(
        /^\s*(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)/,
        "",
      )
      .trim() ?? "";
  const relative = path.posix.join(
    folder,
    noteFileName(title ?? line, namesIn(root, folder)),
  );
  // Text with a heading or properties of its own needs no second title.
  const titled =
    title && !/^(?:---\r?\n|# )/.test(body)
      ? `# ${title}\n\n${body.trim()}`
      : body;
  const created = createFile(root, relative, `${titled.trimEnd()}\n`);
  try {
    indexFilePath(dbPath, root, created);
  } catch {
    // The note is saved. An error would make the user save it twice, and the
    // next scan finds it.
  }
  return created;
}
