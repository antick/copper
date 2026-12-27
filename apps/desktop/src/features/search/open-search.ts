import { useEffect } from "react";
import { formatClause } from "../../../shared/note-query";

const SEARCH_EVENT = "copper:search-vault";
const PAGE_EVENT = "copper:search-page";

/** Opens Vault search with a query, from anywhere in the window. */
export const openVaultSearch = (query: string) =>
  window.dispatchEvent(new CustomEvent(SEARCH_EVENT, { detail: query }));

let pageQuery = "";
/** Shows the passages of a search on one page. */
export function openSearchPage(query: string) {
  pageQuery = query;
  window.dispatchEvent(new CustomEvent(PAGE_EVENT, { detail: query }));
}
export const searchPageQuery = () => pageQuery;

function useQueryEvent(name: string, run: (query: string) => void) {
  useEffect(() => {
    const listen = (event: Event) => run((event as CustomEvent<string>).detail);
    window.addEventListener(name, listen);
    return () => window.removeEventListener(name, listen);
  }, [name, run]);
}
export const useVaultSearchRequests = (run: (query: string) => void) =>
  useQueryEvent(SEARCH_EVENT, run);
export const useSearchPageRequests = (run: (query: string) => void) =>
  useQueryEvent(PAGE_EVENT, run);

/** A tag as a search filter. Names with spaces or odd signs are quoted. */
export const tagQuery = (tag: string) =>
  formatClause({ kind: "tag", not: false, value: tag });
