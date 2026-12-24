import { useCallback, useState } from "react";
import { useFileNameDialog } from "@/features/file-tree/file-name-dialog";
import { reorderProjectIds as reorderIds } from "@/features/tasks/task-project-navigation";
import {
  MAX_SAVED_SEARCHES,
  newSavedSearchId,
  type SavedSearch,
} from "@/lib/copper/saved-searches";

export const SAVED_SEARCH_NAV_PREFIX = "search:";

export function savedSearchNav(id: string) {
  return `${SAVED_SEARCH_NAV_PREFIX}${id}`;
}

export function savedSearchIdOfNav(nav: string): string | undefined {
  return nav.startsWith(SAVED_SEARCH_NAV_PREFIX)
    ? nav.slice(SAVED_SEARCH_NAV_PREFIX.length)
    : undefined;
}

export type SavedSearchAction = "rename" | "delete";

/**
 * Saved searches and their pins for the open Vault. The lists live in the
 * Vault session, never in Markdown, so deleting one never touches a note.
 */
export function useSavedSearches({
  onOpen,
  onDeleted,
}: {
  onOpen: (search: SavedSearch) => void;
  onDeleted: (id: string) => void;
}) {
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [pinned, setPinned] = useState<string[]>([]);
  const { requestName, nameDialog } = useFileNameDialog();

  const restore = useCallback((saved: SavedSearch[], pinnedIds: string[]) => {
    setSearches(saved);
    setPinned(pinnedIds);
  }, []);

  function save(query: string, onReturnFocus?: () => void) {
    const trimmed = query.trim();
    if (!trimmed) return;
    requestName({
      title: "Save search as list",
      label: "List name",
      description: `Notes that match “${trimmed}” appear in this list.`,
      initialValue: trimmed,
      submitLabel: "Save list",
      onReturnFocus,
      onSubmit: async (name) => {
        if (searches.length >= MAX_SAVED_SEARCHES) {
          throw new Error(
            `A Vault can keep up to ${MAX_SAVED_SEARCHES} saved searches.`,
          );
        }
        const search = { id: newSavedSearchId(searches), name, query: trimmed };
        setSearches((current) => [...current, search]);
        onOpen(search);
      },
    });
  }

  function act(
    action: SavedSearchAction,
    search: SavedSearch,
    onReturnFocus?: () => void,
  ) {
    if (action === "delete") {
      setSearches((current) => current.filter(({ id }) => id !== search.id));
      setPinned((current) => current.filter((id) => id !== search.id));
      onDeleted(search.id);
      return;
    }
    requestName({
      title: "Rename list",
      label: "List name",
      description: `Notes that match “${search.query}” appear in this list.`,
      initialValue: search.name,
      submitLabel: "Rename",
      onReturnFocus,
      onSubmit: async (name) =>
        setSearches((current) =>
          current.map((item) =>
            item.id === search.id ? { ...item, name } : item,
          ),
        ),
    });
  }

  function setPinnedState(id: string, value: boolean) {
    setPinned((current) =>
      value
        ? current.includes(id)
          ? current
          : [...current, id]
        : current.filter((item) => item !== id),
    );
  }

  function reorder(fromId: string, toId: string) {
    setSearches((current) => {
      const ids = reorderIds(
        current.map(({ id }) => id),
        fromId,
        toId,
      );
      const byId = new Map(current.map((search) => [search.id, search]));
      return ids.flatMap((id) => byId.get(id) ?? []);
    });
  }

  function reorderPinned(fromId: string, toId: string) {
    setPinned((current) => reorderIds(current, fromId, toId));
  }

  const byId = new Map(searches.map((search) => [search.id, search]));
  return {
    searches,
    pinnedIds: pinned,
    pinnedSearches: pinned.flatMap((id) => byId.get(id) ?? []),
    find: (id: string | undefined) => (id ? byId.get(id) : undefined),
    restore,
    save,
    act,
    setPinned: setPinnedState,
    reorder,
    reorderPinned,
    nameDialog,
  };
}

export type SavedSearchesModel = ReturnType<typeof useSavedSearches>;
