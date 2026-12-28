import { useQueryClient } from "@tanstack/react-query";
import { showNotice } from "@/components/shell/notice";
import { trashWithPassages } from "@/features/editor/passage-review";
import type { useFileNameDialog } from "@/features/file-tree/file-name-dialog";
import { isMarkdownPath } from "@/features/file-tree/file-names";
import type { FileTreeNode } from "@/features/file-tree/types";
import { useChangeLock } from "@/features/locks/locks";
import { vaultKeys } from "@/features/vault/queries";
import { useAppRequest } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import { validateAttachmentFolder } from "@/lib/copper/attachment-folder";
import { flushOpenDocuments } from "@/lib/copper/events";
import { indexSavedFile, rescanAfterMove } from "@/lib/copper/index-saved";
import { messageOf } from "@/lib/message-of";
import { fileName } from "@/lib/paths";
import { leftLocked } from "../../../shared/locks";
import { isArchivedPath } from "../../../shared/task-paths";

function foldersOf(root?: FileTreeNode): string[] {
  if (!root) return [];
  return (root.children ?? []).flatMap((node) =>
    node.kind === "directory" ? [node.path, ...foldersOf(node)] : [],
  );
}

const files = (count: number) => `${count} ${count === 1 ? "file" : "files"}`;

/** Moves, copies, archives and trashes one or several files on request. */
export function useFilePlaceActions({
  vaultId,
  requestName,
  onRenamed,
  onRemoved,
  onOpen,
}: {
  vaultId?: string;
  requestName: ReturnType<typeof useFileNameDialog>["requestName"];
  onRenamed: (from: string, to: string) => string;
  onRemoved: (path: string) => void;
  onOpen: (path: string) => void;
}) {
  const queryClient = useQueryClient();
  const changeLock = useChangeLock(vaultId);

  async function refresh(id: string) {
    await rescanAfterMove(id);
    await queryClient.invalidateQueries({ queryKey: ["vault", id] });
  }

  async function moveAll(id: string, moves: { from: string; to: string }[]) {
    await flushOpenDocuments(id);
    const done: { from: string; to: string; undo?: string }[] = [];
    const problems: string[] = [];
    let links = 0;
    const locked = new Set<string>();
    for (const { from, to } of moves) {
      try {
        const { review } = await copper.files.previewRename(id, from, to);
        const result = await copper.files.rename(id, from, to, {
          review,
          after: done.filter(({ undo }) => undo).at(-1)?.undo,
        });
        done.push({ from, to, undo: result.undo });
        links += result.updated.length;
        for (const path of result.locked ?? []) locked.add(path);
        queryClient.removeQueries({ queryKey: ["file", id, from] });
        const warning = onRenamed(from, to);
        if (warning) problems.push(warning);
      } catch (cause) {
        problems.push(`“${fileName(from)}”: ${messageOf(cause)}`);
      }
    }
    await refresh(id);
    showNotice({
      text: [
        done.length ? `Moved ${files(done.length)}.` : "",
        links
          ? `Updated links in ${links} ${links === 1 ? "note" : "notes"}.`
          : "",
        leftLocked([...locked]),
        ...problems,
      ]
        .filter(Boolean)
        .join(" "),
      action: done.length
        ? { label: "Undo", run: () => void undoMove(id, done) }
        : undefined,
    });
  }

  async function undoMove(
    id: string,
    done: { from: string; to: string; undo?: string }[],
  ) {
    const problems: string[] = [];
    await flushOpenDocuments(id);
    for (const { from, to, undo } of [...done].reverse())
      try {
        const { locked } = await copper.files.rename(
          id,
          to,
          from,
          undo ? { undo } : undefined,
        );
        if (locked?.length) problems.push(leftLocked(locked));
        queryClient.removeQueries({ queryKey: ["file", id, to] });
        onRenamed(to, from);
      } catch (cause) {
        problems.push(`“${fileName(to)}”: ${messageOf(cause)}`);
      }
    await refresh(id);
    showNotice({ text: ["Moved back.", ...problems].join(" ") });
  }

  useAppRequest("move-files", ({ paths, onReturnFocus }) => {
    if (!vaultId || !paths.length) return;
    const tree = queryClient.getQueryData<FileTreeNode>(
      vaultKeys.tree(vaultId),
    );
    const folders = foldersOf(tree).filter(
      (folder) =>
        !paths.some((path) => folder === path || folder.startsWith(`${path}/`)),
    );
    requestName({
      title:
        paths.length === 1
          ? `Move “${fileName(paths[0])}”`
          : `Move ${files(paths.length)}`,
      label: "Folder",
      description:
        "Choose a folder or type a new one. Type / for the top of the Vault. Links to the files keep working.",
      submitLabel: "Move",
      onReturnFocus,
      suggestions: async () => folders.map((value) => ({ value, detail: "" })),
      onSubmit: async (text) => {
        const top = text === "/";
        const result = validateAttachmentFolder(text);
        if (!top && !result.valid) throw new Error(result.message);
        const folder = !top && result.valid ? result.folder : "";
        const moves = paths
          .map((from) => ({
            from,
            to: folder ? `${folder}/${fileName(from)}` : fileName(from),
          }))
          .filter(({ from, to }) => from !== to);
        if (moves.length) await moveAll(vaultId, moves);
      },
    });
  });

  useAppRequest(
    "set-lock",
    ({ path, locked }) => void changeLock(path, locked),
  );

  useAppRequest("duplicate-file", ({ path }) => {
    if (!vaultId) return;
    void (async () => {
      await flushOpenDocuments(vaultId);
      const copy = await copper.files.duplicate(vaultId, path);
      if (isMarkdownPath(copy)) await indexSavedFile(vaultId, copy);
      await queryClient.invalidateQueries({ queryKey: ["vault", vaultId] });
      onOpen(copy);
    })().catch((cause: unknown) =>
      showNotice({ text: `Couldn’t duplicate the file: ${messageOf(cause)}` }),
    );
  });

  useAppRequest("remove-files", ({ paths, to }) => {
    if (!vaultId || !paths.length) return;
    if (
      to === "trash" &&
      !window.confirm(`Move ${files(paths.length)} to the system Trash?`)
    )
      return;
    void (async () => {
      await flushOpenDocuments(vaultId);
      const problems: string[] = [];
      let done = 0;
      for (const path of paths)
        try {
          if (to === "trash") {
            await trashWithPassages(vaultId, path);
            onRemoved(path);
          } else {
            if (isArchivedPath(path) || !isMarkdownPath(path)) continue;
            onRenamed(path, await copper.files.archive(vaultId, path));
          }
          queryClient.removeQueries({ queryKey: ["file", vaultId, path] });
          done += 1;
        } catch (cause) {
          problems.push(`“${fileName(path)}”: ${messageOf(cause)}`);
        }
      await refresh(vaultId);
      showNotice({
        text: [
          to === "trash"
            ? `Moved ${files(done)} to Trash.`
            : `Archived ${done} ${done === 1 ? "note" : "notes"}.`,
          ...problems,
        ].join(" "),
      });
    })().catch((cause: unknown) => showNotice({ text: messageOf(cause) }));
  });
}
