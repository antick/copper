import { useMutation, useQueryClient } from "@tanstack/react-query";
import { trashWithPassages } from "@/features/editor/passage-review";
import type { SupportedFileKind } from "@/features/file-tree/types";
import {
  invalidateIndexedViews,
  refreshAfterRename,
  vaultKeys,
} from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { indexMovedFile, indexSavedFile } from "@/lib/copper/index-saved";

export interface FileMutationTarget {
  path: string;
  kind: string;
  fileKind?: SupportedFileKind;
}

export function useFileMutations(vaultId: string | undefined) {
  const queryClient = useQueryClient();

  function invalidateTree() {
    if (vaultId) {
      void queryClient.invalidateQueries({ queryKey: vaultKeys.tree(vaultId) });
      void queryClient.invalidateQueries({
        queryKey: ["vault", vaultId, "notes"],
      });
    }
  }

  async function rescanFolderChanges(id: string) {
    await copper.search.indexVault(id);
    await Promise.all([
      invalidateIndexedViews(queryClient, id),
      queryClient.invalidateQueries({ queryKey: vaultKeys.tree(id) }),
    ]);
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
    mutationFn: (path: string) =>
      copper.files.createFile(vaultId ?? "", path, ""),
    onSuccess: async (_result, path) => {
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
      if (vaultId) void refreshAfterRename(queryClient, vaultId, from);
      if (kind === "file") {
        await updateIndexForMove(from, to, fileKind === "markdown");
        // Changed links can also be in Journal entries.
        if (vaultId && result.updated.length)
          await invalidateIndexedViews(queryClient, vaultId);
      } else if (vaultId) {
        return rescanFolderChanges(vaultId);
      }
      invalidateTree();
    },
  });
  const trash = useMutation({
    mutationFn: ({ path }: FileMutationTarget) =>
      trashWithPassages(vaultId ?? "", path),
    onSuccess: async (_result, { path, kind }) => {
      if (vaultId && kind === "file") {
        await indexMovedFile(vaultId, path);
      } else if (vaultId) {
        return rescanFolderChanges(vaultId);
      }
      invalidateTree();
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
