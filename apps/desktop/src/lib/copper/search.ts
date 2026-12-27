import { copperInvoke } from "@/lib/copper/invoke";
import type { NoteRecord } from "@/lib/copper/note-views";
import type { ParagraphSuggestion } from "../../../shared/paragraph-suggestion";
import type { Passage, PassageOptions } from "../../../shared/passage-search";

export interface SearchHit {
  path: string;
  title: string;
  snippet: string;
  tags: string[];
  mtimeNs: number;
  /** Vault path of the first image in the note. */
  image?: string;
}

export interface PassageHit extends SearchHit {
  /** Absent in lists that come from elsewhere. */
  kind?: "note" | "board" | "pdf";
  passages?: Passage[];
  total?: number;
}

export interface FoundPassages {
  hits: PassageHit[];
  /** There was too much text in PDFs, so some were not looked at. */
  leftOut?: boolean;
}

/** Notes, boards and PDFs with the lines that match. */
export function findPassages(
  vaultId: string,
  text: string,
  { matchCase, wholeWord, pattern, path, any }: PassageOptions = {},
): Promise<FoundPassages> {
  return copperInvoke<FoundPassages>("search_passages", {
    vaultId,
    query: text,
    matchCase,
    wholeWord,
    pattern,
    path,
    any,
  });
}

export const passages = async (
  ...search: Parameters<typeof findPassages>
): Promise<PassageHit[]> => (await findPassages(...search)).hits;

export function query(
  vaultId: string,
  text: string,
  folder = "all",
): Promise<SearchHit[]> {
  return copperInvoke<SearchHit[]>("search_vault", {
    vaultId,
    query: text,
    folder,
  });
}

export function notePathByTitle(vaultId: string, title: string) {
  return copperInvoke<string | null>("note_path_by_title", { vaultId, title });
}

export function notes(vaultId: string, folder: string): Promise<SearchHit[]> {
  return copperInvoke<SearchHit[]>("list_notes", { vaultId, folder });
}

export function rebuild(vaultId: string): Promise<number> {
  return copperInvoke<number>("rebuild_vault_index", { vaultId });
}

export function indexVault(vaultId: string): Promise<number> {
  return copperInvoke<number>("index_open_vault", { vaultId });
}

export function indexFile(vaultId: string, path: string): Promise<void> {
  return copperInvoke<void>("index_file_path", { vaultId, path });
}

/** Brings the index up to date for many files, also ones that are gone. */
export function indexFiles(vaultId: string, paths: string[]): Promise<void> {
  return copperInvoke<void>("index_file_paths", { vaultId, paths });
}

export function removeIndexed(vaultId: string, path: string): Promise<void> {
  return copperInvoke<void>("remove_indexed_file", { vaultId, path });
}

export interface LinkSuggestion {
  path: string;
  title: string;
  /** Another name of the note that matched. */
  alias?: string;
  heading?: string;
  /** Target for a wiki link, or null when the name does not fit in one. */
  link: string | null;
}

/** Notes and headings for a link that is being written in the note at `path`. */
export function suggestLinks(vaultId: string, text: string, path: string) {
  return copperInvoke<LinkSuggestion[]>("suggest_links", {
    vaultId,
    query: text,
    path,
  });
}

/** Paragraphs for a link that is being written in the note at `path`. */
export function suggestParagraphs(vaultId: string, text: string, path: string) {
  return copperInvoke<ParagraphSuggestion[]>("suggest_paragraphs", {
    vaultId,
    query: text,
    path,
  });
}

/** Groups of words that search treats as the same. */
export const synonyms = (vaultId: string) =>
  copperInvoke<string[][]>("load_synonyms", { vaultId });
export const saveSynonyms = (vaultId: string, groups: string[][]) =>
  copperInvoke<string[][]>("save_synonyms", { vaultId, groups });

/** Every note, or the ones that match a search. `self` is the open note. */
export function records(
  vaultId: string,
  text = "",
  self?: string,
): Promise<NoteRecord[]> {
  return copperInvoke<NoteRecord[]>("list_note_records", {
    vaultId,
    ...(text ? { query: text } : {}),
    ...(self ? { self } : {}),
  });
}
