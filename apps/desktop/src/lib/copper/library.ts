import { copperInvoke } from "@/lib/copper/invoke";
import type { ReadingItem } from "../../../shared/reading-list";
import type { WebClip, WebClipResult, WebPage } from "../../../shared/web-clip";

export interface LibraryItem {
  pdfPath: string;
  notePath: string;
  /** Where the note was in Archive, when asking for it restored it. */
  restoredFrom?: string;
}

/** Picks a PDF in a native dialog and copies it into the library folder. */
export function addPdf(
  vaultId: string,
  libraryFolder: string,
): Promise<LibraryItem | null> {
  return copperInvoke<LibraryItem | null>("add_pdf_to_library", {
    vaultId,
    libraryFolder,
  });
}

/**
 * A Vault PDF's companion note, written beside it when there is none and
 * restored when it is in Archive.
 */
export function createNote(
  vaultId: string,
  path: string,
): Promise<LibraryItem> {
  return copperInvoke<LibraryItem>("create_library_note", { vaultId, path });
}

/** The path is in Archive when the only note is archived. */
export function findNote(
  vaultId: string,
  path: string,
): Promise<string | null> {
  return copperInvoke<string | null>("find_library_note", { vaultId, path });
}

/** PDFs and clipped pages, with their place on the reading list. */
export function reading(vaultId: string): Promise<ReadingItem[]> {
  return copperInvoke<ReadingItem[]>("reading_list", { vaultId });
}

/** Opens a Vault PDF in the operating system's default viewer. */
export function openExternally(vaultId: string, path: string): Promise<void> {
  return copperInvoke<void>("open_pdf_externally", { vaultId, path });
}

/** Downloads a public web page. `cancelClip` with the same id stops it. */
export function fetchPage(
  vaultId: string,
  requestId: string,
  url: string,
): Promise<WebPage> {
  return copperInvoke<WebPage>("clip_web_page", { vaultId, requestId, url });
}

/** Saves a clipped page and its pictures. */
export function saveClip(
  vaultId: string,
  requestId: string,
  clip: WebClip,
): Promise<WebClipResult> {
  return copperInvoke<WebClipResult>("save_web_clip", {
    vaultId,
    requestId,
    clip,
  });
}

export function cancelClip(requestId: string): Promise<null> {
  return copperInvoke<null>("cancel_web_clip", { requestId });
}
