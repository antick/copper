import type { VaultAssistant } from "../../../shared/vault-assistant";
import { openIndex } from "../index/db";
import { folderAround } from "../path";
import { excludedBy } from "./exclusions";

/** As many tags as a request holds. */
const MOST_TAGS = 200;

/**
 * The folders and tags that a model may choose from. The names of folders that
 * are kept from AI stay out, and so do tags that only such notes have.
 */
export function shareableNames(
  root: string,
  dbPath: string,
  rules: VaultAssistant,
  { folders = [], tags = [] }: { folders?: string[]; tags?: string[] },
): { folders: string[]; tags: string[] } {
  if (!rules.folders.length && !rules.tags.length) return { folders, tags };
  return {
    folders: folders.filter(
      (folder) => !folderAround(root, folder, rules.folders),
    ),
    tags: tags.length ? sharedTags(root, dbPath, rules, tags) : [],
  };
}

function sharedTags(
  root: string,
  dbPath: string,
  rules: VaultAssistant,
  tags: readonly string[],
): string[] {
  const notes = new Map<string, string[]>();
  const db = openIndex(dbPath);
  try {
    for (const { path, tag } of db
      .prepare("SELECT DISTINCT file_path AS path, tag FROM tags")
      .iterate() as Iterable<{ path: string; tag: string }>) {
      const key = tag.toLowerCase();
      const known = notes.get(key);
      if (known) known.push(path);
      else notes.set(key, [path]);
    }
  } finally {
    db.close();
  }
  const checked = new Map<string, boolean>();
  const isOpen = (path: string) => {
    const known = checked.get(path);
    if (known !== undefined) return known;
    const open = excludedBy(root, path, rules) === undefined;
    checked.set(path, open);
    return open;
  };
  const shared: string[] = [];
  for (const tag of tags) {
    if (shared.length === MOST_TAGS) break;
    if (notes.get(tag.toLowerCase())?.some(isOpen)) shared.push(tag);
  }
  return shared;
}
