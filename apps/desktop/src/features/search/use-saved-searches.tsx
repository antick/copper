import { useCallback, useState } from "react";
import { useFileNameDialog } from "@/features/file-tree/file-name-dialog";
import { reorderProjectIds as reorderIds } from "@/features/tasks/task-project-navigation";
import { requestApp } from "@/lib/app-requests";
import type { NoteView } from "@/lib/copper/note-views";
import {
  MAX_SAVED_SEARCHES,
  newSavedSearchId,
  renameSearchFolders,
  renameSearchProperty,
  type SavedSearch,
} from "@/lib/copper/saved-searches";
import { liveListOf } from "../../../shared/live-list";

const describe = (search: SavedSearch) =>
  search.query
    ? `Notes that match “${search.query}” appear in this list.`
    : "Notes that match the filters of this view appear in it.";

export const SAVED_SEARCH_NAV_PREFIX = "search:";

export function savedSearchNav(id: string) {
  return `${SAVED_SEARCH_NAV_PREFIX}${id}`;
}

export function savedSearchIdOfNav(nav: string): string | undefined {
  return nav.startsWith(SAVED_SEARCH_NAV_PREFIX)
    ? nav.slice(SAVED_SEARCH_NAV_PREFIX.length)
    : undefined;
}

export type SavedSearchAction = "rename" | "delete" | "to-note";

export interface ViewsRenamed {
  count: number;
  undo: () => void;
}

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

  /** Creates a view of every note, to narrow down with filters. */
  function createView(onReturnFocus?: () => void) {
    requestName({
      title: "New view",
      label: "View name",
      description: "Shows notes as a table or board. Add filters to it later.",
      submitLabel: "Create view",
      onReturnFocus,
      onSubmit: async (name) => {
        if (searches.length >= MAX_SAVED_SEARCHES) {
          throw new Error(
            `A Vault can keep up to ${MAX_SAVED_SEARCHES} saved searches.`,
          );
        }
        const search: SavedSearch = {
          id: newSavedSearchId(searches),
          name,
          query: "",
          view: "table",
        };
        setSearches((current) => [...current, search]);
        onOpen(search);
      },
    });
  }

  function changeView(id: string, view: NoteView) {
    setSearches((current) =>
      current.map((item) =>
        item.id === id
          ? { id: item.id, name: item.name, query: item.query, ...view }
          : item,
      ),
    );
  }

  function renameFolder(from: string, to: string) {
    setSearches((current) => renameSearchFolders(current, from, to));
  }

  /** Returns how many views follow the new name, and how to take it back. */
  function renameProperty(from: string, to: string): ViewsRenamed {
    const changed = searches.flatMap((before) => {
      const after = renameSearchProperty(before, from, to);
      return after === before ? [] : [{ before, after }];
    });
    // A view that was changed in between keeps that change.
    const swap = (was: "before" | "after", now: "before" | "after") =>
      setSearches((current) =>
        current.map(
          (item) => changed.find((pair) => pair[was] === item)?.[now] ?? item,
        ),
      );
    swap("before", "after");
    return { count: changed.length, undo: () => swap("after", "before") };
  }

  function act(
    action: SavedSearchAction,
    search: SavedSearch,
    onReturnFocus?: () => void,
  ) {
    if (action === "to-note") {
      // The note keeps the view in the Vault, so it moves and syncs with it.
      requestApp("new-note", {
        title: search.name,
        contents: `${liveListOf(search)}\n`,
      });
      return;
    }
    if (action === "delete") {
      setSearches((current) => current.filter(({ id }) => id !== search.id));
      setPinned((current) => current.filter((id) => id !== search.id));
      onDeleted(search.id);
      return;
    }
    requestName({
      title: "Rename list",
      label: "List name",
      description: describe(search),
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
    createView,
    changeView,
    renameFolder,
    renameProperty,
    act,
    setPinned: setPinnedState,
    reorder,
    reorderPinned,
    nameDialog,
  };
}

export type SavedSearchesModel = ReturnType<typeof useSavedSearches>;
