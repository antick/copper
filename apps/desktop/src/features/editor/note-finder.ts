import {
  collectSupportedFilePaths,
  type FileTreeNode,
} from "@/features/file-tree/types";
import { journalLinkableNotes } from "@/features/journal/journal-notes";
import { createNoteResolver } from "../../../shared/link-resolver";

type Notes = readonly { path: string; title: string }[];
interface Lookup {
  tree: FileTreeNode | undefined;
  notes: Notes | undefined;
  find: ReturnType<typeof createNoteResolver>;
}
let last: Lookup | undefined;

/**
 * Finds notes by name. Many embeds and links ask after each change of the
 * notes, so the lookup is only built again when a list is another one.
 */
export function noteFinder(
  tree: FileTreeNode | undefined,
  notes: Notes | undefined,
): (target: string) => string | undefined {
  let lookup = last;
  if (!lookup || lookup.tree !== tree || lookup.notes !== notes) {
    const all = journalLinkableNotes(
      collectSupportedFilePaths(tree),
      notes ?? [],
    );
    lookup = { tree, notes, find: createNoteResolver(all) };
    last = lookup;
  }
  const { find } = lookup;
  return (target) => find(target.split("#")[0]);
}
