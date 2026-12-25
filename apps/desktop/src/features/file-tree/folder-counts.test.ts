import { describe, expect, it } from "vitest";
import { folderNoteCounts } from "@/features/file-tree/folder-counts";
import type { FileTreeNode } from "@/features/file-tree/types";

function file(path: string, fileKind?: FileTreeNode["fileKind"]) {
  return {
    name: path.split("/").at(-1) ?? path,
    path,
    kind: "file",
    fileKind,
  } satisfies FileTreeNode;
}

function folder(path: string, children: FileTreeNode[]): FileTreeNode {
  return {
    name: path.split("/").at(-1) ?? path,
    path,
    kind: "directory",
    children,
  };
}

const tree = folder("", [
  folder("Projects", [
    file("Projects/plan.md", "markdown"),
    folder("Projects/Copper", [
      file("Projects/Copper/notes.md", "markdown"),
      file("Projects/Copper/paper.pdf", "pdf"),
      file("Projects/Copper/map.canvas", "canvas"),
      file("Projects/Copper/idea.excalidraw", "sketch"),
      file("Projects/Copper/logo.png", "image"),
      file("Projects/Copper/data.json", "data"),
    ]),
    folder("Projects/Empty", []),
  ]),
  file("root.md", "markdown"),
]);

describe("folderNoteCounts", () => {
  it("counts notes, PDFs, boards and sketches in nested folders", () => {
    const counts = folderNoteCounts(tree);
    expect(counts.get("Projects/Copper")).toBe(4);
    expect(counts.get("Projects")).toBe(5);
    expect(counts.get("Projects/Empty")).toBeUndefined();
    expect(counts.has("")).toBe(false);
  });

  it("raises the folder and each ancestor when a note is added", () => {
    const before = folderNoteCounts(tree);
    const copper = tree.children?.[0]?.children?.[1];
    const added = folder("", [
      folder("Projects", [
        file("Projects/plan.md", "markdown"),
        folder("Projects/Copper", [
          ...(copper?.children ?? []),
          file("Projects/Copper/new.md", "markdown"),
        ]),
      ]),
    ]);
    const after = folderNoteCounts(added);
    expect(after.get("Projects/Copper")).toBe(
      (before.get("Projects/Copper") ?? 0) + 1,
    );
    expect(after.get("Projects")).toBe((before.get("Projects") ?? 0) + 1);
  });

  it("returns no counts without a tree", () => {
    expect(folderNoteCounts(undefined).size).toBe(0);
  });
});
