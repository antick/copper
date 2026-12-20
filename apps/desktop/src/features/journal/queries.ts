import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { copper } from "@/lib/copper";
import type {
  JournalEntry,
  UpdateJournalEntryInput,
} from "@/lib/copper/journal";

export const journalKeys = {
  all: (vaultId: string) => ["vault", vaultId, "journal"] as const,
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

function useJournalCache(vaultId: string) {
  const queryClient = useQueryClient();
  return {
    upsert(entry: JournalEntry) {
      queryClient.setQueryData<JournalEntry[]>(
        journalKeys.entries(vaultId),
        (rows) =>
          [...(rows ?? []).filter((row) => row.id !== entry.id), entry].sort(
            byNewest,
          ),
      );
    },
    remove(id: string) {
      queryClient.setQueryData<JournalEntry[]>(
        journalKeys.entries(vaultId),
        (rows) => rows?.filter((row) => row.id !== id),
      );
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
  const settle = { onSettled: () => void cache.refresh() };
  const create = useMutation({
    mutationFn: (body: string) => copper.journal.createEntry(vaultId, body),
    onSuccess: cache.upsert,
    ...settle,
  });
  const update = useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: UpdateJournalEntryInput;
    }) => copper.journal.updateEntry(vaultId, id, input),
    onSuccess: cache.upsert,
    ...settle,
  });
  const archive = useMutation({
    mutationFn: (id: string) => copper.journal.archiveEntry(vaultId, id),
    onSuccess: cache.upsert,
    ...settle,
  });
  const restore = useMutation({
    mutationFn: (id: string) => copper.journal.restoreEntry(vaultId, id),
    onSuccess: cache.upsert,
    ...settle,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      await copper.journal.deleteEntry(vaultId, id);
      return id;
    },
    onSuccess: cache.remove,
    ...settle,
  });
  return { create, update, archive, restore, remove };
}
