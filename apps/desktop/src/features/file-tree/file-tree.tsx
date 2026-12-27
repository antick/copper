import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { writeAsOnePage } from "@/features/combined/combined-notes";
import { useFileNameDialog } from "@/features/file-tree/file-name-dialog";
import { childPath, renamedPath } from "@/features/file-tree/file-names";
import { FilePeek } from "@/features/file-tree/file-peek";
import { placeItems } from "@/features/file-tree/file-place-items";
import {
  FileSelectionBar,
  useFileSelection,
} from "@/features/file-tree/file-selection";
import { FileTreeContextMenu } from "@/features/file-tree/file-tree-menu";
import { FileTreeRow } from "@/features/file-tree/file-tree-row";
import { flattenVisibleTree } from "@/features/file-tree/flatten-visible-tree";
import { folderNoteCounts } from "@/features/file-tree/folder-counts";
import { FolderStyleDialog } from "@/features/file-tree/folder-style-dialog";
import {
  type FileChangeCallbacks,
  useFileMutations,
} from "@/features/file-tree/mutations";
import {
  collectSupportedFilePaths,
  type FileTreeNode,
  type VisibleTreeRow,
  withoutHiddenFolders,
} from "@/features/file-tree/types";
import { readingMenuItems } from "@/features/library/reading-list";
import { useLocks } from "@/features/locks/locks";
import { collectMarkdownNotes } from "@/features/search/notes-from-tree";
import { useSettings } from "@/features/settings/settings-provider";
import { newNoteText } from "@/features/templates/folder-template";
import { FolderTemplateDialog } from "@/features/templates/folder-template-dialog";
import { templatePaths } from "@/features/templates/template";
import { requestApp } from "@/lib/app-requests";
import type { FolderStyle, FolderStyles } from "@/lib/copper/folder-styles";
import { lockAround } from "../../../shared/locks";

const VIRTUALIZE_AFTER = 200;

export function FileTree({
  tree: fullTree,
  selectedPath,
  onSelect,
  onPinFile,
  onOpenLibraryNote,
  onNewDrawing,
  mode = "tree",
  vaultId,
  onFileCreated,
  onPathRenamed,
  onPathRemoved,
  onBeforeFileOperation,
  folderStyles = {},
  onFolderStyle,
  onShowCards,
  hiddenFolders,
  onHideFolder,
  onLinksUpdated,
}: {
  tree: FileTreeNode;
  selectedPath?: string;
  onSelect?: (path: string, kind: string) => void;
  onPinFile?: (path: string) => void;
  onOpenLibraryNote?: (path: string) => void;
  onNewDrawing?: (folder: string, kind: "canvas" | "sketch") => void;
  mode?: "folders" | "tree";
  vaultId?: string;
  onFileCreated?: (path: string) => void;
  onBeforeFileOperation?: () => Promise<void>;
  folderStyles?: FolderStyles;
  onFolderStyle?: (path: string, style: FolderStyle) => void;
  onShowCards?: (folder: string) => void;
  hiddenFolders?: readonly string[];
  onHideFolder?: (path: string) => void;
} & FileChangeCallbacks) {
  const tree = useMemo(
    () => withoutHiddenFolders(fullTree, hiddenFolders ?? []),
    [fullTree, hiddenFolders],
  );
  const locks = useLocks(vaultId);
  const [styling, setStyling] = useState<{
    path: string;
    returnFocus: () => void;
  } | null>(null);
  const [templating, setTemplating] = useState<{
    path: string;
    returnFocus: () => void;
  } | null>(null);
  const { templatesFolder } = useSettings();
  const mutations = useFileMutations(vaultId, {
    onPathRenamed,
    onPathRemoved,
    onLinksUpdated,
  });
  const { requestName, nameDialog, reviewRename } = useFileNameDialog();
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const next = new Set<string>();
    for (const child of tree.children ?? []) {
      if (child.kind === "directory" && child.children?.length) {
        next.add(child.path);
      }
    }
    return next;
  });
  const [focusedPath, setFocusedPath] = useState<string | undefined>(() =>
    selectedPath && selectedPath.length > 0
      ? selectedPath
      : tree.children?.find(
          (child) => mode === "tree" || child.kind === "directory",
        )?.path,
  );
  const parentRef = useRef<HTMLDivElement>(null);
  const rows = useMemo(
    () => flattenVisibleTree(tree, expanded, mode === "tree"),
    [tree, expanded, mode],
  );

  const selection = useFileSelection(
    useMemo(
      () =>
        rows.flatMap(({ node }) => (node.kind === "file" ? [node.path] : [])),
      [rows],
    ),
    selectedPath,
  );
  const noteCounts = useMemo(() => folderNoteCounts(tree), [tree]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 26,
    enabled: rows.length > VIRTUALIZE_AFTER,
  });

  async function prepareFileOperation() {
    try {
      await onBeforeFileOperation?.();
      return true;
    } catch (error) {
      window.alert(
        error instanceof Error
          ? `Couldn’t save the active file: ${error.message}`
          : "Couldn’t save the active file.",
      );
      return false;
    }
  }

  function toggle(path: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }

  function move(delta: number) {
    const index = rows.findIndex((row) => row.node.path === focusedPath);
    const nextIndex =
      index < 0
        ? delta > 0
          ? 0
          : rows.length - 1
        : Math.max(0, Math.min(rows.length - 1, index + delta));
    const next = rows[nextIndex];
    if (next) {
      setFocusedPath(next.node.path);
    }
  }

  function requestNewNote(folder: string, onReturnFocus?: () => void) {
    requestName({
      onReturnFocus,
      title: "New note",
      label: "File name",
      submitLabel: "Create note",
      onSubmit: async (name) => {
        const path = childPath(
          folder,
          /\.(md|markdown)$/i.test(name) ? name : `${name}.md`,
        );
        const contents = vaultId ? await newNoteText(vaultId, path) : "";
        await mutations.createFile.mutateAsync({ path, contents });
        onFileCreated?.(path);
      },
    });
  }

  function requestNewFolder(folder: string, onReturnFocus?: () => void) {
    requestName({
      onReturnFocus,
      title: "New folder",
      label: "Folder name",
      submitLabel: "Create folder",
      onSubmit: (name) =>
        mutations.createFolder.mutateAsync(childPath(folder, name)),
    });
  }

  function requestRename(node: FileTreeNode, onReturnFocus?: () => void) {
    requestName({
      onReturnFocus,
      title: node.kind === "directory" ? "Rename folder" : "Rename file",
      label: node.kind === "directory" ? "Folder name" : "File name",
      initialValue: node.name,
      submitLabel: "Rename",
      onSubmit: async (name) => {
        const next = renamedPath(node.path, name, {
          directory: node.kind === "directory",
        });
        if (next === node.path) return;
        await onBeforeFileOperation?.();
        if (!vaultId) return;
        const review = await reviewRename(vaultId, node.path, next);
        if (review === null) return;
        await mutations.rename.mutateAsync({
          review,
          from: node.path,
          to: next,
          kind: node.kind,
          fileKind: node.fileKind,
        });
      },
    });
  }

  async function requestTrash(node: FileTreeNode) {
    if (!window.confirm(`Move “${node.name}” to the system Trash?`)) {
      return;
    }
    if (!(await prepareFileOperation())) return;
    mutations.trash.mutate(
      { path: node.path, kind: node.kind, fileKind: node.fileKind },
      {
        onError: (error) =>
          window.alert(
            error instanceof Error
              ? error.message
              : "Couldn’t move the item to Trash.",
          ),
      },
    );
  }

  async function requestArchive(node: FileTreeNode, restore = false) {
    if (!(await prepareFileOperation())) return;
    const mutation = restore ? mutations.restore : mutations.archive;
    mutation.mutate(node.path, {
      onSuccess: (next) => {
        const warning = onPathRenamed?.(node.path, next);
        if (warning) showNotice({ text: warning });
      },
      onError: (error) =>
        window.alert(
          error instanceof Error
            ? error.message
            : `Couldn’t ${restore ? "restore" : "archive"} the note.`,
        ),
    });
  }

  function renderRow(row: VisibleTreeRow) {
    return (
      <FileTreeContextMenu
        key={row.node.path}
        isFolder={row.node.kind === "directory"}
        isRoot={row.node.path === ""}
        fileKind={row.node.fileKind}
        archived={row.node.path.startsWith("Archive/")}
        places={
          vaultId
            ? [
                ...(row.node.kind === "directory"
                  ? []
                  : readingMenuItems(vaultId, row.node.path)),
                ...placeItems(
                  vaultId,
                  row.node.path,
                  row.node.kind === "directory",
                  locks,
                ),
              ]
            : undefined
        }
        onNewNote={(returnFocus) => requestNewNote(row.node.path, returnFocus)}
        onNewFolder={(returnFocus) =>
          requestNewFolder(row.node.path, returnFocus)
        }
        onRename={(returnFocus) => requestRename(row.node, returnFocus)}
        onArchive={() => void requestArchive(row.node)}
        onRestore={() => void requestArchive(row.node, true)}
        onTrash={() => void requestTrash(row.node)}
        onExport={
          vaultId
            ? (onReturnFocus) => {
                const { name, path } = row.node;
                const parts = collectMarkdownNotes(row.node).map((note) => ({
                  path: note.path,
                  label: note.path
                    .slice(path ? path.length + 1 : 0)
                    .replace(/\.(md|markdown)$/i, ""),
                }));
                if (parts.length)
                  requestApp("export-notes", {
                    title: name || "Notes",
                    parts,
                    collection: true,
                    onReturnFocus,
                  });
                else showNotice({ text: "This folder has no Markdown notes." });
              }
            : undefined
        }
        onCombine={() => {
          const paths = collectMarkdownNotes(row.node).map(({ path }) => path);
          if (paths.length)
            writeAsOnePage(
              paths,
              `${row.node.name || "All notes"} as one page`,
              row.node.path,
            );
          else showNotice({ text: "This folder has no notes." });
        }}
        onStyle={
          onFolderStyle
            ? (returnFocus) => setStyling({ path: row.node.path, returnFocus })
            : undefined
        }
        onTemplate={(returnFocus) =>
          setTemplating({ path: row.node.path, returnFocus })
        }
        onCards={onShowCards ? () => onShowCards(row.node.path) : undefined}
        onHide={onHideFolder ? () => onHideFolder(row.node.path) : undefined}
        onNewDrawing={
          onNewDrawing && row.node.kind === "directory"
            ? (kind) => onNewDrawing(row.node.path, kind)
            : undefined
        }
        onOpenLibraryNote={
          onOpenLibraryNote && row.node.fileKind === "pdf"
            ? () => onOpenLibraryNote(row.node.path)
            : undefined
        }
      >
        <FileTreeRow
          row={row}
          selected={selectedPath === row.node.path}
          focused={focusedPath === row.node.path}
          chosen={selection.chosen.has(row.node.path)}
          onPick={(event) => selection.pick(event, row.node.path)}
          onSelect={() => {
            setFocusedPath(row.node.path);
            onSelect?.(row.node.path, row.node.kind);
          }}
          onToggle={() => toggle(row.node.path)}
          onPinFile={() => onPinFile?.(row.node.path)}
          noteCount={noteCounts.get(row.node.path)}
          folderStyle={folderStyles[row.node.path]}
          locked={lockAround(row.node.path, locks) !== undefined}
        />
      </FileTreeContextMenu>
    );
  }

  const rendered =
    rows.length > VIRTUALIZE_AFTER
      ? virtualizer.getVirtualItems().map((item) => {
          const row = rows[item.index];
          if (!row) {
            return null;
          }
          return (
            <div
              key={row.node.path}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${item.start}px)`,
              }}
            >
              {renderRow(row)}
            </div>
          );
        })
      : rows.map((row) => renderRow(row));

  return (
    <>
      {nameDialog}
      {styling && onFolderStyle ? (
        <FolderStyleDialog
          name={styling.path.split("/").at(-1) ?? styling.path}
          style={folderStyles[styling.path] ?? {}}
          onChange={(style) => onFolderStyle(styling.path, style)}
          onReturnFocus={styling.returnFocus}
          onClose={() => setStyling(null)}
        />
      ) : null}
      {templating ? (
        <FolderTemplateDialog
          folder={templating.path}
          templates={templatePaths(
            collectSupportedFilePaths(fullTree),
            templatesFolder,
          )}
          templatesFolder={templatesFolder}
          onReturnFocus={templating.returnFocus}
          onClose={() => setTemplating(null)}
        />
      ) : null}
      <div
        ref={parentRef}
        role="tree"
        aria-label={
          mode === "tree" ? "Vault files and folders" : "Vault folders"
        }
        className="copper-file-tree"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Escape" && selection.chosen.size) {
            event.preventDefault();
            selection.clear();
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            move(1);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            move(-1);
          } else if (event.key === "ArrowRight" && focusedPath) {
            const index = rows.findIndex(
              (row) => row.node.path === focusedPath,
            );
            const row = rows[index];
            if (row?.node.kind === "directory" && row.node.children?.length) {
              event.preventDefault();
              if (!row.expanded) toggle(focusedPath);
              else if (rows[index + 1]?.depth === row.depth + 1) {
                setFocusedPath(rows[index + 1]?.node.path);
              }
            }
          } else if (event.key === "ArrowLeft" && focusedPath) {
            const index = rows.findIndex(
              (row) => row.node.path === focusedPath,
            );
            const row = rows[index];
            if (row) {
              event.preventDefault();
              if (row.node.kind === "directory" && row.expanded) {
                setExpanded((current) => {
                  const next = new Set(current);
                  next.delete(focusedPath);
                  return next;
                });
              } else {
                const parent = rows
                  .slice(0, index)
                  .reverse()
                  .find((candidate) => candidate.depth < row.depth);
                setFocusedPath(parent?.node.path ?? focusedPath);
              }
            }
          } else if (event.key === "F2" && focusedPath) {
            const row = rows.find((item) => item.node.path === focusedPath);
            if (row?.node.path) {
              event.preventDefault();
              void requestRename(row.node);
            }
          } else if (event.key === "Enter" && focusedPath) {
            const row = rows.find((item) => item.node.path === focusedPath);
            if (row) {
              if (row.node.kind === "file") {
                onPinFile?.(row.node.path);
              } else {
                onSelect?.(row.node.path, row.node.kind);
                if (row.node.children?.length) {
                  toggle(row.node.path);
                }
              }
            }
          }
        }}
      >
        {rows.length > VIRTUALIZE_AFTER ? (
          <div
            style={{ height: virtualizer.getTotalSize(), position: "relative" }}
          >
            {rendered}
          </div>
        ) : (
          rendered
        )}
        <FileSelectionBar {...selection} />
      </div>
      {vaultId ? <FilePeek vaultId={vaultId} tree={parentRef} /> : null}
    </>
  );
}
