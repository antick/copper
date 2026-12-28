import { useSyncExternalStore } from "react";
import { showNotice } from "@/components/shell/notice";
import { fillAsking } from "@/features/templates/template-questions";
import { copper } from "@/lib/copper";
import {
  type FolderTemplates,
  normalizeFolderTemplates,
  templateFolder,
} from "@/lib/copper/folder-templates";
import { fileStem } from "@/lib/paths";

let templates: FolderTemplates = {};
const listeners = new Set<() => void>();

/** Many parts of the app add notes, so the choice is kept in one place. */
export function setFolderTemplates(
  next: FolderTemplates | ((current: FolderTemplates) => FolderTemplates),
) {
  templates = normalizeFolderTemplates(
    typeof next === "function" ? next(templates) : next,
  );
  for (const listener of listeners) listener();
}

export const useFolderTemplates = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => templates,
  );

/** Reads a template, or says why the note starts empty. */
export async function readTemplate(
  vaultId: string,
  path: string,
): Promise<string> {
  try {
    return (await copper.files.read(vaultId, path))[0];
  } catch {
    showNotice({
      text: `The template “${path}” can’t be read, so the note starts empty.`,
    });
    return "";
  }
}

/** Puts a title that the file name can't have on top of a filled template. */
export function withTitle(text: string, title: string): string {
  if (text.includes(title)) return text;
  const [properties = ""] =
    /^---\r?\n(?:[\s\S]*?\r?\n)?---(?:\r?\n|$)\s*/.exec(text) ?? [];
  return `${properties}# ${title}\n\n${text.slice(properties.length)}`;
}

/**
 * The text that a new note at a path starts with: the filled template of the
 * nearest folder that has one. Leaving its questions adds no note.
 */
export async function newNoteText(
  vaultId: string,
  path: string,
  title = fileStem(path),
  day?: Date,
): Promise<string> {
  const folder = templateFolder(
    templates,
    path.split("/").slice(0, -1).join("/"),
  );
  if (folder === undefined) return "";
  const template = await readTemplate(vaultId, templates[folder]);
  return fillAsking(template, title, day);
}
