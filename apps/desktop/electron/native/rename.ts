import { followBoardRename } from "./boards";
import { renamePath } from "./files/service";
import { isIndexReady } from "./index/db";
import { indexVault } from "./index/indexer";
import { followLibraryRename } from "./library/library";
import { followLinkRename, type LinkRename } from "./note-links";

export interface RenameResult extends LinkRename {
  path: string;
  /** Links to the old name may be left, because the index could not be read. */
  unchecked: boolean;
}

/** Renames a file or folder and points every link in the Vault to it. */
export function renameWithLinks(
  root: string,
  dbPath: string,
  from: string,
  to: string,
): RenameResult {
  let unchecked = false;
  // Links are found through the index, so it has to know the old names.
  if (!isIndexReady(dbPath))
    try {
      indexVault(dbPath, root);
    } catch {
      unchecked = true;
    }
  const path = renamePath(root, from, to);
  let links: LinkRename = { updated: [], failed: 0 };
  try {
    // Both read the index from before the rename, so refresh it last.
    links = followLinkRename(root, dbPath, from, path);
    followLibraryRename(root, dbPath, from, path);
  } catch {
    unchecked = true;
  }
  try {
    if (links.updated.length) indexVault(dbPath, root);
  } catch {
    // The files are right. The next scan repairs the index.
  }
  followBoardRename(root, from, path);
  return { path, ...links, unchecked };
}
