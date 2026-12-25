import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { withDocumentWriteLock } from "@/features/editor/document-write-lock";
import { fileKeys } from "@/features/editor/file-keys";
import { useNoteList } from "@/features/search/queries";
import { useSettings } from "@/features/settings/settings-provider";
import { withoutTemplates } from "@/features/templates/template";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import {
  applyNoteView,
  type NoteRecord,
  propertyUses,
} from "@/lib/copper/note-views";
import type { SavedSearch } from "@/lib/copper/saved-searches";
import type { SearchHit } from "@/lib/copper/search";

/** Notes with their properties. They refresh with the note lists. */
export function useNoteRecords(
  vaultId: string | undefined,
  query = "",
  enabled = true,
) {
  return useQuery({
    queryKey: [...vaultKeys.notes(vaultId ?? "", "records"), query],
    queryFn: () => copper.search.records(vaultId ?? "", query),
    enabled: Boolean(vaultId) && enabled,
  });
}

/** Names and values of properties in the Vault, read when first needed. */
export function usePropertyUses(vaultId: string | undefined, enabled = true) {
  const records = useNoteRecords(vaultId, "", enabled);
  return useMemo(() => propertyUses(records.data ?? []), [records.data]);
}

/** The notes of a saved search with its filters and order applied. */
export function useSavedSearchNotes(
  vaultId: string | undefined,
  search: SavedSearch | undefined,
): { data: SearchHit[] | undefined; records?: NoteRecord[] } {
  const viewed = Boolean(
    search && (!search.query || search.filters?.length || search.view),
  );
  // Plain searches keep using the search results they always had.
  const plain = useNoteList(
    vaultId,
    "all",
    viewed ? "" : (search?.query ?? ""),
  );
  const records = useNoteRecords(vaultId, search?.query ?? "", viewed);
  const { templatesFolder } = useSettings();
  const found = useMemo(() => {
    if (!search || !records.data) return undefined;
    // Looking for text or for a folder can still find templates.
    const asked =
      search.query ||
      search.filters?.some(
        (filter) =>
          filter.property === "folder" &&
          filter.value.trim() &&
          (filter.test === "is" || filter.test === "contains"),
      );
    return applyNoteView(
      asked ? records.data : withoutTemplates(records.data, templatesFolder),
      search,
    );
  }, [records.data, search, templatesFolder]);
  return viewed ? { data: found, records: found } : { data: plain.data };
}

/** Changes a note's frontmatter and refreshes what shows it. */
export async function updateNoteProperties(
  queryClient: QueryClient,
  vaultId: string,
  path: string,
  values: Record<string, unknown>,
) {
  await withDocumentWriteLock(vaultId, path, async () => {
    await flushOpenDocuments(vaultId);
    const payload = await copper.properties.update(vaultId, path, values);
    queryClient.setQueryData(fileKeys.detail(vaultId, path), payload);
    return payload;
  });
  await copper.search.indexFile(vaultId, path);
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: fileKeys.properties(vaultId, path),
    }),
    queryClient.invalidateQueries({ queryKey: ["vault", vaultId, "notes"] }),
  ]);
}

export function useUpdateNoteProperties(vaultId: string | undefined) {
  const queryClient = useQueryClient();
  return (path: string, values: Record<string, unknown>) =>
    vaultId
      ? updateNoteProperties(queryClient, vaultId, path, values)
      : Promise.resolve();
}
