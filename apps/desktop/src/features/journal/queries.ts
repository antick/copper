import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { copper } from "@/lib/copper";
import { markCopperSave } from "@/lib/copper/events";
import type {
  JournalEntry,
  UpdateJournalEntryInput,
} from "@/lib/copper/journal";

export const journalKeys = {
  all: (vaultId: string) => ["vault", vaultId, "journal"] as const,
  problems: (vaultId: string) =>
    ["vault", vaultId, "journal", "problems"] as const,
  entries: (vaultId: string) =>
    ["vault", vaultId, "journal", "entries"] as const,
};

function byNewest(a: JournalEntry, b: JournalEntry) {
  return b.created.localeCompare(a.created) || b.id.localeCompare(a.id);
}

/** Active and archived entries; views filter on the client. */
export function useJournalEntries(vaultId: string | undefined) {
  return useQuery({
    queryKey: journalKeys.entries(vaultId ?? ""),
    queryFn: () =>
      copper.journal.listEntries(vaultId ?? "", { includeArchived: true }),
    enabled: Boolean(vaultId),
  });
}

export function useJournalProblems(vaultId: string | undefined) {
  return useQuery({
    queryKey: journalKeys.problems(vaultId ?? ""),
    queryFn: () => copper.journal.listProblems(vaultId ?? ""),
    enabled: Boolean(vaultId),
  });
}

function useJournalCache(vaultId: string) {
  const queryClient = useQueryClient();
  const setRows = (change: (rows: JournalEntry[]) => JournalEntry[]) =>
    queryClient.setQueryData<JournalEntry[]>(
      journalKeys.entries(vaultId),
      (rows) => (rows ? change(rows) : rows),
    );
  return {
    /** Replaces the row at `previousPath` (or the entry's own path). */
    put(entry: JournalEntry, previousPath = entry.path) {
      // The watcher reports this write too; skip refreshing for it.
      markCopperSave(vaultId, entry.path);
      if (previousPath !== entry.path) markCopperSave(vaultId, previousPath);
      setRows((rows) =>
        [
          ...rows.filter(
            (row) => row.path !== previousPath && row.path !== entry.path,
          ),
          entry,
        ].sort(byNewest),
      );
    },
    remove(path: string) {
      markCopperSave(vaultId, path);
      setRows((rows) => rows.filter((row) => row.path !== path));
    },
    refresh() {
      return queryClient.invalidateQueries({
        queryKey: journalKeys.all(vaultId),
      });
    },
  };
}

export function useJournalMutations(vaultId: string) {
  const cache = useJournalCache(vaultId);
  // A successful save returns the authoritative entry, so the cache is
  // updated in place; only a failure triggers a full refresh.
  const settle = { onError: () => void cache.refresh() };
  const create = useMutation({
    mutationFn: (body: string) => copper.journal.createEntry(vaultId, body),
    onSuccess: (entry: JournalEntry) => cache.put(entry),
    ...settle,
  });
  const update = useMutation({
    mutationFn: ({
      path,
      input,
    }: {
      path: string;
      input: UpdateJournalEntryInput;
    }) => copper.journal.updateEntry(vaultId, path, input),
    onSuccess: (entry: JournalEntry, { path }) => cache.put(entry, path),
    ...settle,
  });
  const archive = useMutation({
    mutationFn: ({
      path,
      expectedHash,
    }: {
      path: string;
      expectedHash?: string;
    }) => copper.journal.archiveEntry(vaultId, path, { expectedHash }),
    onSuccess: (entry: JournalEntry, { path }) => cache.put(entry, path),
    ...settle,
  });
  const restore = useMutation({
    mutationFn: (path: string) => copper.journal.restoreEntry(vaultId, path),
    onSuccess: (entry: JournalEntry, path: string) => cache.put(entry, path),
    ...settle,
  });
  const remove = useMutation({
    mutationFn: async (path: string) => {
      await copper.journal.deleteEntry(vaultId, path);
      return path;
    },
    onSuccess: (path: string) => cache.remove(path),
    ...settle,
  });
  return { create, update, archive, restore, remove };
}
