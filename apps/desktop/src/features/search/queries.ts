import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useVaultTree } from "@/features/file-tree/queries";
import { withoutHiddenFolders } from "@/features/file-tree/types";
import {
  collectMarkdownNotes,
  mergeIndexedNotes,
  normalizeScope,
  notesInScope,
} from "@/features/search/notes-from-tree";
import { useSettings } from "@/features/settings/settings-provider";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { isExact, type SearchOptions } from "../../../shared/find-lines";

/** One search, for the whole Vault or with all passages of one note. */
function passageQuery(
  vaultId: string | undefined,
  text: string,
  options: SearchOptions & { any?: boolean },
  path?: string,
) {
  // Spaces can be part of an expression.
  const query = isExact(options) ? text : text.trim();
  return {
    queryKey: [
      ...vaultKeys.notes(vaultId ?? "", ":passages"),
      query,
      options.matchCase,
      options.wholeWord,
      options.pattern,
      options.any,
      path,
    ],
    queryFn: () =>
      copper.search.findPassages(
        vaultId ?? "",
        query,
        path ? { ...options, path } : options,
      ),
    enabled: Boolean(vaultId && query.trim()),
    staleTime: 0,
    // A wrong expression stays wrong.
    retry: false,
  };
}

/** Notes and boards with the lines that match a search. */
export const usePassages = (
  vaultId: string | undefined,
  text: string,
  options: SearchOptions & { any?: boolean },
) => {
  const found = useQuery(passageQuery(vaultId, text, options));
  return { ...found, data: found.data?.hits, leftOut: found.data?.leftOut };
};

/** All passages of some notes. Those that are not there yet are left out. */
export const useNotePassages = (
  vaultId: string | undefined,
  text: string,
  options: SearchOptions & { any?: boolean },
  paths: readonly string[],
) =>
  useQueries({
    queries: paths.map((path) => passageQuery(vaultId, text, options, path)),
    combine: (results) => results.flatMap(({ data }) => data?.hits ?? []),
  });

export function useNoteList(
  vaultId: string | undefined,
  scope: string,
  searchQuery: string,
) {
  const activeScope = normalizeScope(scope);
  const { hiddenFolders } = useSettings();
  const activeSearch = searchQuery.trim();
  const searching = activeSearch.length > 0;
  const tree = useVaultTree(vaultId);
  const indexed = useQuery({
    queryKey: searching
      ? [...vaultKeys.notes(vaultId ?? "", "search"), activeSearch]
      : vaultKeys.notes(vaultId ?? "", activeScope),
    queryFn: () =>
      searching
        ? copper.search.query(vaultId ?? "", activeSearch, activeScope)
        : copper.search.notes(vaultId ?? "", activeScope),
    enabled: Boolean(vaultId),
    // A note-list query owns its active scope. Carrying rows from the prior
    // folder, search term, or Vault makes those rows actionable in the wrong
    // context while the new request is pending.
    staleTime: 0,
  });

  // useVaultTree intentionally keeps its previous result while a Vault key is
  // changing. Do not let that placeholder become fallback notes for the new
  // Vault; indexed results for the new key may still be shown independently.
  const activeTree = tree.isPlaceholderData ? undefined : tree.data;
  const fromTree = useMemo(
    () =>
      notesInScope(
        collectMarkdownNotes(
          activeTree && withoutHiddenFolders(activeTree, hiddenFolders ?? []),
        ),
        activeScope,
      ),
    [activeScope, activeTree, hiddenFolders],
  );

  if (searching) {
    return {
      ...indexed,
      data: notesInScope(indexed.data ?? [], activeScope),
      isPending: Boolean(vaultId && indexed.isPending),
    };
  }

  const data = mergeIndexedNotes(fromTree, indexed.data, activeScope);
  return {
    ...indexed,
    data,
    // If the tree is a cross-Vault placeholder or the active scope has no
    // fallback rows yet, expose a compact loading state instead of rendering
    // cards from the previous query key. Once indexed data arrives, it is
    // valid even while the tree refresh is still in flight.
    isPending: Boolean(
      vaultId &&
        !data.length &&
        (indexed.isPending ||
          tree.isPlaceholderData ||
          (tree.isPending && !activeTree)),
    ),
  };
}
