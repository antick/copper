import { randomUUID } from "node:crypto";
import { CopperError } from "./errors";
import { saveFile } from "./files/service";
import { isLockError, sameLocks } from "./locks";

/** A note that a command changed, with its text from before. */
export interface NoteEdit {
  path: string;
  contents: string;
  hash: string;
}

interface Undo {
  token: string;
  root: string;
  edits: NoteEdit[];
}
// Only the last change, in memory. Text to restore never comes from the page.
let last: Undo | undefined;

export function keepUndo(root: string, edits: NoteEdit[]): string | undefined {
  if (!edits.length) return undefined;
  const token = randomUUID();
  last = { token, root, edits };
  setTimeout(() => {
    if (last?.token === token) last = undefined;
  }, 60_000).unref();
  return token;
}

/** Puts back the notes that did not change since. */
export function undoEdits(root: string, token: string) {
  if (last?.token !== token || last.root !== root)
    throw CopperError.invalid("Undo expired. No notes were changed.");
  const { edits } = last;
  last = undefined;
  const changed: string[] = [];
  const failed: string[] = [];
  const locked: string[] = [];
  sameLocks()(() => {
    for (const { path, contents, hash } of edits) {
      try {
        saveFile(root, path, contents, hash);
        changed.push(path);
      } catch (error) {
        (isLockError(error) ? locked : failed).push(path);
      }
    }
  });
  return { changed, failed, locked };
}
