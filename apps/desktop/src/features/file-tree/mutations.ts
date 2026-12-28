import { useMutation, useQueryClient } from "@tanstack/react-query";
import { showNotice } from "@/components/shell/notice";
import { trashWithPassages } from "@/features/editor/passage-review";
import type { SupportedFileKind } from "@/features/file-tree/types";
import {
  invalidateIndexedViews,
  refreshAfterRename,
  vaultKeys,
} from "@/features/vault/queries";
import { vaultFileKey } from "@/features/vault/vault-files";
import { copper } from "@/lib/copper";
import type { RenameResult } from "@/lib/copper/files";
import {
  indexMovedFile,
  indexSavedFile,
  rescanAfterMove,
} from "@/lib/copper/index-saved";

export interface FileMutationTarget {
  path: string;
  kind: string;
  fileKind?: SupportedFileKind;
}

export interface FileChangeCallbacks {
  onPathRenamed?: (from: string, to: string) => string;
  onPathRemoved?: (path: string) => void;
  onLinksUpdated?: (
    from: string,
    to: string,
    result: RenameResult,
    warning: string,
  ) => void;
}

export function useFileMutations(
  vaultId: string | undefined,
  callbacks: FileChangeCallbacks = {},
) {
  const queryClient = useQueryClient();

  function invalidateTree() {
    if (vaultId) {
      void queryClient.invalidateQueries({ queryKey: vaultKeys.tree(vaultId) });
      void queryClient.invalidateQueries({
        queryKey: ["vault", vaultId, "notes"],
      });
      refreshReview(vaultId);
    }
  }

  /** Notes in review follow a move and go away with a deleted note. */
  function refreshReview(id: string) {
    void queryClient.invalidateQueries({
      queryKey: vaultFileKey(id, "review"),
    });
  }

  async function rescanFolderChanges(id: string) {
    const warning = await rescanAfterMove(id);
    refreshReview(id);
    await Promise.all([
      invalidateIndexedViews(queryClient, id),
      queryClient.invalidateQueries({ queryKey: vaultKeys.tree(id) }),
    ]);
    return warning;
  }

  async function updateIndexForMove(
    from: string,
    to: string,
    markdown: boolean,
  ) {
    if (!vaultId) return;
    await indexMovedFile(vaultId, from, markdown ? to : undefined);
  }

  const createFile = useMutation({
    mutationFn: ({ path, contents }: { path: string; contents: string }) =>
      copper.files.createFile(vaultId ?? "", path, contents),
    onSuccess: async (_result, { path }) => {
      if (vaultId) await indexSavedFile(vaultId, path);
      invalidateTree();
    },
  });
  const createFolder = useMutation({
    mutationFn: (path: string) =>
      copper.files.createFolder(vaultId ?? "", path),
    onSuccess: invalidateTree,
  });
  const rename = useMutation({
    mutationFn: ({
      from,
      to,
      review,
    }: { from: string; to: string; review: string } & Omit<
      FileMutationTarget,
      "path"
    >) => copper.files.rename(vaultId ?? "", from, to, { review }),
    onSuccess: async (result, { from, to, kind, fileKind }) => {
      const warnings = [callbacks.onPathRenamed?.(from, to)];
      if (vaultId) void refreshAfterRename(queryClient, vaultId, from);
      if (kind === "file") {
        await updateIndexForMove(from, to, fileKind === "markdown");
        // Changed links can also be in Journal entries.
        if (vaultId && result.updated.length)
          await invalidateIndexedViews(queryClient, vaultId);
        invalidateTree();
      } else if (vaultId) {
        warnings.push(await rescanFolderChanges(vaultId));
      }
      callbacks.onLinksUpdated?.(
        from,
        to,
        result,
        warnings.filter(Boolean).join(" "),
      );
    },
  });
  const trash = useMutation({
    mutationFn: ({ path }: FileMutationTarget) =>
      trashWithPassages(vaultId ?? "", path),
    onSuccess: async (cleanupWarning, { path, kind }) => {
      callbacks.onPathRemoved?.(path);
      if (vaultId && kind === "file") {
        await indexMovedFile(vaultId, path);
        invalidateTree();
      }
      const searchWarning =
        vaultId && kind !== "file" ? await rescanFolderChanges(vaultId) : "";
      if (cleanupWarning || searchWarning)
        showNotice({
          text: ["Moved to Trash.", cleanupWarning, searchWarning]
            .filter(Boolean)
            .join(" "),
        });
    },
  });
  const archive = useMutation({
    mutationFn: (path: string) => copper.files.archive(vaultId ?? "", path),
    onSuccess: async (to, from) => {
      await updateIndexForMove(from, to, true);
      invalidateTree();
    },
  });
  const restore = useMutation({
    mutationFn: (path: string) => copper.files.restore(vaultId ?? "", path),
    onSuccess: async (to, from) => {
      await updateIndexForMove(from, to, true);
      invalidateTree();
    },
  });

  return { createFile, createFolder, rename, trash, archive, restore };
}
