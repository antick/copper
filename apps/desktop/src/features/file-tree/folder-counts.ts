import type { FileTreeNode } from "@/features/file-tree/types";
import {
  collectFileItems,
  collectMarkdownNotes,
} from "@/features/search/notes-from-tree";

/**
 * Counts the note-list items (notes, PDFs, boards and sketches) under each
 * folder, nested folders included. The tree refreshes on every file change,
 * so the counts stay current without their own query.
 */
export function folderNoteCounts(tree?: FileTreeNode): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of [
    ...collectMarkdownNotes(tree),
    ...collectFileItems(tree),
  ]) {
    const parts = item.path.split("/");
    for (let end = parts.length - 1; end > 0; end -= 1) {
      const folder = parts.slice(0, end).join("/");
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
  }
  return counts;
}
