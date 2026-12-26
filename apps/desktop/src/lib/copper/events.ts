import { queryClient } from "@/app/query-client";
import { hasDocumentDrafts } from "@/features/editor/document-drafts";
import { flushDocumentSaves } from "@/features/editor/document-save-queue";
import { fileKeys } from "@/features/editor/file-keys";
import { invalidateBacklinks, vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import {
  isJournalStorageDirectory,
  isJournalStorageFile,
} from "../../../shared/journal";

const dirtyDocuments = new Set<string>();
const recentCopperSaves = new Map<string, number>();
const recentGitOps = new Map<string, number>();
const documentKey = (vaultId: string, path: string) => `${vaultId}:${path}`;
const RECENT_SAVE_MS = 2_000;
const RECENT_GIT_MS = 2_000;

export function markDocumentDirty(
  vaultId: string,
  path: string,
  dirty: boolean,
) {
  const key = documentKey(vaultId, path);
  if (dirty) dirtyDocuments.add(key);
  else dirtyDocuments.delete(key);
}

export function markCopperSave(vaultId: string, path: string) {
  recentCopperSaves.set(documentKey(vaultId, path), Date.now());
}

export function isRecentCopperSave(vaultId: string, path: string) {
  const savedAt = recentCopperSaves.get(documentKey(vaultId, path));
  return savedAt !== undefined && Date.now() - savedAt < RECENT_SAVE_MS;
}

export function markVaultGitOperation(vaultId: string) {
  recentGitOps.set(vaultId, Date.now());
}

export function isRecentVaultGitOperation(vaultId: string) {
  const at = recentGitOps.get(vaultId);
  return at !== undefined && Date.now() - at < RECENT_GIT_MS;
}

export type FlushDocumentsDetail = {
  vaultId?: string;
  enqueue: (promise: Promise<void>) => void;
};

export async function flushOpenDocuments(vaultId?: string): Promise<void> {
  await flushDocumentSaves(vaultId);
  const pending: Promise<void>[] = [];
  window.dispatchEvent(
    new CustomEvent<FlushDocumentsDetail>("copper:flush-documents", {
      detail: {
        vaultId,
        enqueue(promise) {
          pending.push(promise);
        },
      },
    }),
  );
  await Promise.all(pending);
  if (hasDocumentDrafts(vaultId))
    throw new Error(
      "Unsaved note drafts remain. Reopen those notes and save or resolve their conflicts before continuing.",
    );
}

export type FileSystemEvent =
  | { type: "created"; path: string }
  | { type: "modified"; path: string }
  | { type: "removed"; path: string }
  | { type: "renamed"; from: string; to: string };

/**
 * Invalidate every contextual note query for a Vault, not only the currently
 * selected folder. Mutations can affect an all-notes result and any number of
 * cached folder/search views at the same time.
 */
export async function invalidateVaultNoteQueries(vaultId: string) {
  await Promise.all([
    invalidateBacklinks(queryClient, vaultId),
    queryClient.invalidateQueries({ queryKey: vaultKeys.tree(vaultId) }),
    queryClient.invalidateQueries({
      queryKey: ["vault", vaultId, "notes"],
    }),
    // A companion note can appear, move or go away outside the reader.
    queryClient.invalidateQueries({
      queryKey: ["vault", vaultId, "library-note"],
    }),
  ]);
}

/**
 * Apply one filesystem event and invalidate after the index operation settles.
 * Invalidating only before indexing lets a refetch win the race and cache the
 * pre-mutation index until the next unrelated event.
 */
export async function handleVaultFileSystemEvent(
  vaultId: string,
  payload: FileSystemEvent,
) {
  if (payload.type === "created" || payload.type === "modified") {
    await Promise.resolve(copper.search.indexFile(vaultId, payload.path)).catch(
      () => undefined,
    );
    const key = documentKey(vaultId, payload.path);
    const shouldReload =
      !dirtyDocuments.has(key) &&
      !isRecentCopperSave(vaultId, payload.path) &&
      !isRecentVaultGitOperation(vaultId);
    if (shouldReload) {
      void queryClient.invalidateQueries({
        queryKey: fileKeys.detail(vaultId, payload.path),
      });
      void queryClient.invalidateQueries({
        queryKey: fileKeys.properties(vaultId, payload.path),
      });
    }
  } else if (payload.type === "removed") {
    await Promise.resolve(
      copper.search.removeIndexed(vaultId, payload.path),
    ).catch(() => undefined);
    queryClient.removeQueries({
      queryKey: fileKeys.detail(vaultId, payload.path),
    });
  } else if (payload.type === "renamed") {
    await Promise.resolve(
      copper.search.removeIndexed(vaultId, payload.from),
    ).catch(() => undefined);
    await Promise.resolve(copper.search.indexFile(vaultId, payload.to)).catch(
      () => undefined,
    );
  }

  await invalidateVaultNoteQueries(vaultId);
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["vault", vaultId, "tasks"] }),
    (await affectsJournal(vaultId, payload))
      ? queryClient.invalidateQueries({
          queryKey: ["vault", vaultId, "journal"],
        })
      : undefined,
  ]);
}

/**
 * Journal lists only its own entry files, so other Vault changes and the
 * echo of Copper's own Journal writes do not refetch it.
 */
async function affectsJournal(vaultId: string, payload: FileSystemEvent) {
  const managed = (path: string) =>
    isJournalStorageFile(path) || isJournalStorageDirectory(path);
  if (payload.type === "renamed")
    return managed(payload.from) || managed(payload.to);
  const { path } = payload;
  if (!managed(path)) return false;
  if (!isRecentCopperSave(vaultId, path) || !isJournalStorageFile(path))
    return true;
  // A sync tool may have changed the same file immediately after our write.
  const entries = queryClient.getQueryData<
    Array<{ path: string; hash: string }>
  >(["vault", vaultId, "journal", "entries"]);
  if (!entries) return true;
  const cached = entries.find((entry) => entry.path === path);
  if (payload.type === "removed") return Boolean(cached);
  if (!cached) return true;
  try {
    const [, revision] = await copper.files.read(vaultId, path);
    return revision.hash !== cached.hash;
  } catch {
    // A failed read cannot establish that this was our own write.
    return true;
  }
}

export function subscribeToVaultFs(
  handler: (payload: FileSystemEvent) => void,
): () => void {
  return (
    window.copperDesktop?.on("vault://fs", (payload) => {
      handler(payload as FileSystemEvent);
    }) ?? (() => undefined)
  );
}

export async function listenToVaultEvents(vaultId: string) {
  return subscribeToVaultFs((payload) => {
    void handleVaultFileSystemEvent(vaultId, payload);
  });
}
