import {
  AlignLeft,
  BookOpen,
  Braces,
  Code2,
  File,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Image,
  type LucideIcon,
  Music,
  PenTool,
  Waypoints,
} from "lucide-react";
import { forwardRef, type HTMLAttributes, type MouseEvent } from "react";
import { FolderIcon } from "@/features/file-tree/folder-icon";
import { treeVisibleName } from "@/features/file-tree/tree-visible-name";
import type { FileTreeNode, VisibleTreeRow } from "@/features/file-tree/types";
import { LockMark } from "@/features/locks/lock-bar";
import { useSettings } from "@/features/settings/settings-provider";
import type { FolderStyle } from "@/lib/copper/folder-styles";
import { LEFT_ROW_INSET } from "@/lib/left-pane-layout";

export const TREE_ROW_BASE_INSET = LEFT_ROW_INSET;
export const TREE_DEPTH_STEP = 12;
export const TREE_ROW_ICON_SIZE = 14;

const KIND_ICONS: Partial<Record<string, LucideIcon>> = {
  code: Code2,
  data: Braces,
  text: AlignLeft,
  image: Image,
  pdf: BookOpen,
  canvas: Waypoints,
  sketch: PenTool,
  audio: Music,
  video: Film,
  other: File,
};

/** Files whose start can be shown beside the tree. */
const canPeek = ({ kind, fileKind }: FileTreeNode) =>
  kind === "file" &&
  fileKind !== undefined &&
  !["audio", "video", "other"].includes(fileKind);

const ROW_ICON_STYLE = {
  width: TREE_ROW_ICON_SIZE,
  height: TREE_ROW_ICON_SIZE,
  minWidth: TREE_ROW_ICON_SIZE,
  flexShrink: 0,
} as const;

export function treeRowPadding(depth: number) {
  return TREE_ROW_BASE_INSET + depth * TREE_DEPTH_STEP;
}

export const FileTreeRow = forwardRef<
  HTMLDivElement,
  {
    row: VisibleTreeRow;
    selected: boolean;
    focused: boolean;
    /** Part of a selection of several files. */
    chosen?: boolean;
    /** Hears a click first. True when it changed the selection. */
    onPick?: (event: MouseEvent) => boolean;
    onSelect: () => void;
    onToggle: () => void;
    onPinFile?: () => void;
    /** Notes, PDFs, boards and sketches inside a folder, nested included. */
    noteCount?: number;
    /** Icon and color chosen for a folder. */
    folderStyle?: FolderStyle;
    /** Copper does not change it, by its own lock or the one of a folder. */
    locked?: boolean;
  } & HTMLAttributes<HTMLDivElement>
>(function FileTreeRow(
  {
    row,
    selected,
    focused,
    chosen,
    onPick,
    onSelect,
    onToggle,
    onPinFile,
    noteCount,
    folderStyle,
    locked = false,
    ...props
  },
  ref,
) {
  const isFolder = row.node.kind === "directory";
  const hasChildren = isFolder && Boolean(row.node.children?.length);
  const { showExtensions } = useSettings();
  const visibleName = showExtensions
    ? row.node.name
    : treeVisibleName(row.node.name, row.node.kind, row.node.typeLabel);
  const Icon = isFolder
    ? hasChildren && row.expanded
      ? FolderOpen
      : Folder
    : (KIND_ICONS[row.node.fileKind ?? ""] ?? FileText);

  return (
    <div
      ref={ref}
      {...props}
      role="treeitem"
      aria-selected={selected}
      aria-expanded={hasChildren ? row.expanded : undefined}
      aria-label={row.node.name}
      aria-description={
        [
          isFolder && noteCount
            ? `${noteCount} ${noteCount === 1 ? "item" : "items"}`
            : "",
          locked ? "Locked" : "",
        ]
          .filter(Boolean)
          .join(", ") || undefined
      }
      aria-level={row.depth + 1}
      tabIndex={focused ? 0 : -1}
      className="copper-tree-row"
      data-file={canPeek(row.node) ? row.node.path : undefined}
      data-selected={selected}
      data-chosen={chosen || undefined}
      data-focused={focused}
      style={{ paddingLeft: treeRowPadding(row.depth) }}
      onClick={(event) => {
        if (isFolder && event.detail > 1) {
          return;
        }
        if (onPick?.(event)) return;
        onSelect();
        if (hasChildren) {
          onToggle();
        }
      }}
      onDoubleClick={() => {
        if (!isFolder) {
          onPinFile?.();
        }
      }}
    >
      {isFolder && folderStyle ? (
        <FolderIcon
          className="copper-tree-icon"
          style={folderStyle}
          size={TREE_ROW_ICON_SIZE}
        />
      ) : (
        <Icon
          className="copper-tree-icon"
          size={TREE_ROW_ICON_SIZE}
          strokeWidth={1.75}
          aria-hidden="true"
          style={ROW_ICON_STYLE}
        />
      )}
      <span className="copper-tree-name">{visibleName}</span>
      {locked ? <LockMark /> : null}
      {!isFolder && row.node.typeLabel && !showExtensions ? (
        <span className="copper-tree-type" aria-hidden="true">
          {row.node.typeLabel}
        </span>
      ) : null}
      {isFolder && noteCount ? (
        <span className="copper-tree-count" aria-hidden="true">
          {noteCount}
        </span>
      ) : null}
    </div>
  );
});
