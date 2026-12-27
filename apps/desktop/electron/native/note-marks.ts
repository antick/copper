import fs from "node:fs";
import path from "node:path";
import { COPPER_DIR } from "../../shared/task-paths";
import { CopperError } from "./errors";
import { normalizeRelative, resolveInVault, toPosix } from "./path";
import { readVaultJson, writeVaultJson } from "./vault-json";

/** Comments, versions of phrases and cuts of notes, one file for each note. */
const FOLDER = "marks";
const MOST = 2_000_000;

export interface NoteMarks {
  path: string;
  marks: unknown;
  /** The file is there, but it can’t be read. */
  damaged?: true;
}

const fileOf = (note: string) => {
  const relative = toPosix(normalizeRelative(note));
  if (!relative) throw CopperError.invalid("A note path is required");
  return `${FOLDER}/${relative}.json`;
};

export function saveNoteMarks(root: string, note: string, marks: string) {
  if (marks.length > MOST)
    throw CopperError.invalid("The comments of this note are too large");
  writeVaultJson(root, fileOf(note), marks ? JSON.parse(marks) : undefined);
  if (!marks) removeEmptyFolders(root, path.posix.dirname(fileOf(note)));
}

function removeEmptyFolders(root: string, folder: string) {
  for (let at = folder; at !== "."; at = path.posix.dirname(at))
    try {
      fs.rmdirSync(resolveInVault(root, `${COPPER_DIR}/${at}`));
    } catch {
      return;
    }
}

export function loadNoteMarks(root: string): NoteMarks[] {
  const home = resolveInVault(root, `${COPPER_DIR}/${FOLDER}`);
  let files: string[];
  try {
    files = fs.readdirSync(home, { recursive: true }) as string[];
  } catch (error) {
    // A Vault that is away has not lost its comments.
    if (
      (error as NodeJS.ErrnoException).code !== "ENOENT" ||
      !fs.existsSync(root)
    )
      throw error;
    return [];
  }
  return files
    .map(toPosix)
    .filter((file) => file.endsWith(".json"))
    .map((file): NoteMarks => {
      const note = file.slice(0, -".json".length);
      try {
        return { path: note, marks: readVaultJson(root, `${FOLDER}/${file}`) };
      } catch {
        // One damaged file must not hide the comments of other notes.
        return { path: note, marks: null, damaged: true };
      }
    });
}
