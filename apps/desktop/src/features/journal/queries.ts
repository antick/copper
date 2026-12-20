import {
  skipToken,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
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
function entriesQuery(vaultId: string) {
  return {
    queryKey: journalKeys.entries(vaultId),
    queryFn: () =>
      copper.journal.listEntries(vaultId, { includeArchived: true }),
  };
}

function problemsQuery(vaultId: string) {
  return {
    queryKey: journalKeys.problems(vaultId),
    queryFn: () => copper.journal.listProblems(vaultId),
  };
}

export function useJournalEntries(vaultId: string | undefined) {
  return useQuery({
    ...entriesQuery(vaultId ?? ""),
    enabled: Boolean(vaultId),
  });
}

export function useJournalProblems(vaultId: string | undefined) {
  return useQuery({
    ...problemsQuery(vaultId ?? ""),
    enabled: Boolean(vaultId),
  });
}

// Each failed write supersedes any older repair for the same path.
type Repairs = Map<string, symbol>;

function useJournalCache(vaultId: string) {
  const queryClient = useQueryClient();
  // Keep outstanding paths when opening an issue unmounts Journal.
  const repairKey = ["journal-index-repairs", vaultId] as const;
  const { data: repairs = new Map<string, symbol>() } = useQuery<Repairs>({
    queryKey: repairKey,
    queryFn: skipToken,
    gcTime: Infinity,
  });
  function queueRepair(...paths: string[]) {
    queryClient.setQueryData<Repairs>(repairKey, (current) => {
      const next = new Map(current);
      for (const path of paths) next.set(path, Symbol());
      return next;
    });
  }
  const setRows = (change: (rows: JournalEntry[]) => JournalEntry[]) =>
    queryClient.setQueryData<JournalEntry[]>(
      journalKeys.entries(vaultId),
      (rows) => (rows ? change(rows) : rows),
    );
  return {
    repairs,
    async retryIndex() {
      // Reconcile each path against disk. A move can leave both a stale
      // source row and a missing destination. Never replay the file action.
      for (const path of repairs.keys())
        await copper.search.indexFile(vaultId, path);
      // Journal may have unmounted during the repair. Verify against fresh
      // disk results even if both queries are inactive or already collected.
      await queryClient.cancelQueries({ queryKey: journalKeys.all(vaultId) });
      const [problems] = await Promise.all([
        queryClient.fetchQuery({ ...problemsQuery(vaultId), staleTime: 0 }),
        queryClient.fetchQuery({ ...entriesQuery(vaultId), staleTime: 0 }),
      ]);
      if (problems.some((problem) => repairs.has(problem.path)))
        throw new Error("A Journal file is still unreadable.");
      queryClient.setQueryData<Repairs>(repairKey, (current) => {
        const next = new Map(current);
        for (const [path, revision] of repairs) {
          if (next.get(path) === revision) next.delete(path);
        }
        return next;
      });
    },
    /** Replaces the row at `previousPath` (or the entry's own path). */
    put(entry: JournalEntry, previousPath = entry.path) {
      if (entry.indexPending) queueRepair(previousPath, entry.path);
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
    remove(path: string, pending: boolean) {
      if (pending) queueRepair(path);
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
  const settle = { onError: () => cache.refresh() };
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
    mutationFn: (path: string) => copper.journal.deleteEntry(vaultId, path),
    onSuccess: (result, path) =>
      cache.remove(path, Boolean(result?.indexPending)),
    ...settle,
  });
  const mutationKey = ["journal-repair", vaultId] as const;
  const repair = useMutation({ mutationKey, mutationFn: cache.retryIndex });
  const repairing = useIsMutating({ mutationKey }) > 0;
  return {
    create,
    update,
    archive,
    restore,
    remove,
    repair,
    repairing,
    indexPending: cache.repairs.size > 0,
  };
}
