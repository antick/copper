import { queryClient } from "@/app/query-client";
import {
  hasDocumentDrafts,
  hasDraftsElsewhere,
} from "@/features/editor/document-drafts";
import { flushDocumentSaves } from "@/features/editor/document-save-queue";
import { fileKeys } from "@/features/editor/file-keys";
import { refreshTaskFiles } from "@/features/tasks/queries";
import { invalidateBacklinks, vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import {
  isJournalStorageDirectory,
  isJournalStorageFile,
} from "../../../shared/journal";
import { LOCKS_FILE } from "../../../shared/locks";

const dirtyDocuments = new Set<string>();
const recentCopperSaves = new Map<string, number>();
const recentGitOps = new Map<string, number>();
const documentKey = (vaultId: string, path: string) => `${vaultId}:${path}`;
const RECENT_SAVE_MS = 2_000;
const RECENT_GIT_MS = 2_000;
/** How long to wait for text in other windows. */
const ELSEWHERE_MS = 2_000;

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
  // Another window saves shortly after its last key press.
  const end = Date.now() + ELSEWHERE_MS;
  while (hasDraftsElsewhere(vaultId) && Date.now() < end)
    await new Promise((resolve) => setTimeout(resolve, 50));
  if (hasDocumentDrafts(vaultId) || hasDraftsElsewhere(vaultId))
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

/** Brings a note window up to date. The main window keeps the index. */
export async function handleNoteWindowEvent(
  vaultId: string,
  event: FileSystemEvent,
) {
  reloadDocument(vaultId, event);
  await invalidateVaultNoteQueries(vaultId);
}

const ignore = () => undefined;

/** Brings the index up to date. Many files go in one step. */
async function indexEvents(vaultId: string, events: FileSystemEvent[]) {
  const { search } = copper;
  const [event] = events;
  if (events.length > 1) {
    const paths = events.flatMap((item) =>
      item.type === "renamed" ? [item.from, item.to] : [item.path],
    );
    await search.indexFiles(vaultId, [...new Set(paths)]).catch(ignore);
  } else if (event.type === "renamed") {
    await Promise.resolve(search.removeIndexed(vaultId, event.from)).catch(
      ignore,
    );
    await Promise.resolve(search.indexFile(vaultId, event.to)).catch(ignore);
  } else if (event.type === "removed")
    await Promise.resolve(search.removeIndexed(vaultId, event.path)).catch(
      ignore,
    );
  else
    await Promise.resolve(search.indexFile(vaultId, event.path)).catch(ignore);
}

/** Makes an open document read its file again after a change from outside. */
function reloadDocument(vaultId: string, event: FileSystemEvent) {
  if (event.type === "renamed") return;
  const { path } = event;
  if (path === LOCKS_FILE) {
    // Another window, another program or Git changed the locks.
    void queryClient.invalidateQueries({
      queryKey: ["vault", vaultId, "locks"],
    });
    return;
  }
  if (event.type === "removed") {
    queryClient.removeQueries({ queryKey: fileKeys.detail(vaultId, path) });
    return;
  }
  if (
    dirtyDocuments.has(documentKey(vaultId, path)) ||
    isRecentCopperSave(vaultId, path) ||
    isRecentVaultGitOperation(vaultId)
  )
    return;
  void queryClient.invalidateQueries({
    queryKey: fileKeys.detail(vaultId, path),
  });
  void queryClient.invalidateQueries({
    queryKey: fileKeys.properties(vaultId, path),
  });
}

/** Refreshes every list that the events can change, once for all of them. */
async function refreshLists(vaultId: string, events: FileSystemEvent[]) {
  await invalidateVaultNoteQueries(vaultId);
  const journal = async () => {
    for (const event of events)
      if (await affectsJournal(vaultId, event)) return true;
    return false;
  };
  await Promise.all([
    refreshTaskFiles(
      queryClient,
      vaultId,
      events.map((event) => (event.type === "renamed" ? event.to : event.path)),
    ),
    (await journal())
      ? queryClient.invalidateQueries({
          queryKey: ["vault", vaultId, "journal"],
        })
      : undefined,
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
  await indexEvents(vaultId, [payload]);
  reloadDocument(vaultId, payload);
  await refreshLists(vaultId, [payload]);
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

/**
 * Follows changes of files. Events that arrive while others are indexed are
 * handled together, so a change of many notes refreshes the lists only once.
 */
export async function listenToVaultEvents(vaultId: string) {
  let waiting: FileSystemEvent[] = [];
  let busy = false;
  const unsubscribe = subscribeToVaultFs((payload) => {
    waiting.push(payload);
    if (!busy) void drain();
  });
  async function drain() {
    busy = true;
    while (waiting.length) {
      const events = waiting;
      waiting = [];
      await indexEvents(vaultId, events);
      for (const event of events) reloadDocument(vaultId, event);
      // A slow list must not hold up the next events.
      void refreshLists(vaultId, events);
    }
    busy = false;
  }
  return () => {
    waiting = [];
    unsubscribe();
  };
}
