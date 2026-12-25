import {
  type NoteFilter,
  type NoteView,
  normalizeNoteView,
} from "./note-views";

/**
 * A Vault search saved as a named list in the Notes sidebar. An empty query
 * covers every note, which its filters can narrow down.
 */
export interface SavedSearch extends NoteView {
  id: string;
  name: string;
  query: string;
}

export const MAX_SAVED_SEARCHES = 100;
const MAX_NAME_LENGTH = 200;
const MAX_QUERY_LENGTH = 1000;

/**
 * Keeps well-formed saved searches in their stored order, drops duplicates by
 * id and limits the count and text lengths. Shared by the main process and
 * the renderer so both read session files the same way.
 */
export function normalizeSavedSearches(value: unknown): SavedSearch[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const searches: SavedSearch[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const { id, name, query } = item as Record<string, unknown>;
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    const view = normalizeNoteView(item as Record<string, unknown>);
    if (typeof query !== "string") continue;
    // An empty search without a view would only repeat All Notes.
    if (!query.trim() && !Object.keys(view).length) continue;
    const label =
      typeof name === "string" && name.trim() ? name : query || "Notes";
    seen.add(id);
    searches.push({
      id,
      name: label.trim().slice(0, MAX_NAME_LENGTH),
      query: query.trim().slice(0, MAX_QUERY_LENGTH),
      ...view,
    });
    if (searches.length === MAX_SAVED_SEARCHES) break;
  }
  return searches;
}

/** Keeps pinned ids that still name a saved search, in pinned order. */
export function normalizePinnedSearches(
  value: unknown,
  searches: readonly SavedSearch[],
): string[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set(searches.map((search) => search.id));
  return [
    ...new Set(
      value.filter((id): id is string => typeof id === "string" && ids.has(id)),
    ),
  ];
}

export function newSavedSearchId(searches: readonly SavedSearch[]): string {
  const ids = new Set(searches.map((search) => search.id));
  for (;;) {
    const id = `search-${Math.random().toString(36).slice(2, 10)}`;
    if (!ids.has(id)) return id;
  }
}

/** Keeps folder filters pointing at a folder that was renamed. */
export function renameSearchFolders(
  searches: readonly SavedSearch[],
  from: string,
  to: string,
): SavedSearch[] {
  const rename = (filter: NoteFilter) =>
    filter.property === "folder" &&
    (filter.value === from || filter.value.startsWith(`${from}/`))
      ? { ...filter, value: `${to}${filter.value.slice(from.length)}` }
      : filter;
  return searches.map((search) =>
    search.filters
      ? { ...search, filters: search.filters.map(rename) }
      : search,
  );
}
