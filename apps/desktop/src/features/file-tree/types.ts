import { isHiddenPath } from "@/lib/copper/attachment-folder";
import type { FileKind } from "../../../shared/file-kinds";

/** Every kind of file that the Vault lists. */
export type SupportedFileKind = FileKind;

export interface FileTreeNode {
  name: string;
  path: string;
  kind: "file" | "directory" | string;
  fileKind?: SupportedFileKind;
  typeLabel?: string;
  mtimeNs?: number;
  children?: FileTreeNode[];
}

export function findFileNode(
  root: FileTreeNode | undefined,
  path: string | undefined,
): FileTreeNode | undefined {
  if (!root || !path) return undefined;
  if (root.path === path) return root;
  for (const child of root.children ?? []) {
    const found = findFileNode(child, path);
    if (found) return found;
  }
  return undefined;
}

export function collectSupportedFilePaths(root?: FileTreeNode): string[] {
  if (!root) return [];
  const paths: string[] = [];
  function walk(node: FileTreeNode) {
    if (node.kind === "file") paths.push(node.path);
    for (const child of node.children ?? []) walk(child);
  }
  walk(root);
  return paths;
}

export interface VisibleTreeRow {
  node: FileTreeNode;
  depth: number;
  expanded: boolean;
}

/** The tree without folders the user hid from the Vault. */
export function withoutHiddenFolders(
  root: FileTreeNode,
  hidden: readonly string[],
): FileTreeNode {
  if (!hidden.length || !root.children) return root;
  return {
    ...root,
    children: root.children
      .filter((child) => !isHiddenPath(child.path, hidden))
      .map((child) => withoutHiddenFolders(child, hidden)),
  };
}
