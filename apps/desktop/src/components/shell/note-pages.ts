import { TODOS_NAV } from "@/features/note-todos/queries";

export const MAP_NAV = "link-map";
export const PROPERTIES_NAV = "properties";
export const SEARCH_NAV = "search-page";

/** Pages that take the place of the note list and the editor. */
export const NOTE_PAGES = {
  [TODOS_NAV]: "To-dos",
  [MAP_NAV]: "Map",
  [PROPERTIES_NAV]: "Properties",
  [SEARCH_NAV]: "Search results",
} as const;

export type NotePage = keyof typeof NOTE_PAGES;

export const isNotePage = (nav: string): nav is NotePage =>
  Object.hasOwn(NOTE_PAGES, nav);
