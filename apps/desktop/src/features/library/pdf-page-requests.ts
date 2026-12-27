/**
 * Page requests from links such as `paper.pdf#page=3`. A request waits here
 * until the reader for that file consumes it, so it works whether the reader
 * is already open or opens because of the link.
 */
export const PDF_PAGE_EVENT = "copper:pdf-page";

export interface PdfPageRequest {
  vaultId: string;
  path: string;
  page: number;
  /** Words to mark, such as those of a search. Each is found by itself. */
  words?: string[];
}

const pending = new Map<string, number>();
const words = new Map<string, string[]>();
const keyFor = (vaultId: string, path: string) =>
  JSON.stringify([vaultId, path]);

export function requestPdfPage(request: PdfPageRequest) {
  const key = keyFor(request.vaultId, request.path);
  pending.set(key, request.page);
  if (request.words?.length) words.set(key, request.words);
  else words.delete(key);
  window.dispatchEvent(
    new CustomEvent<PdfPageRequest>(PDF_PAGE_EVENT, { detail: request }),
  );
}

export function takePdfPage(vaultId: string, path: string): number | null {
  const key = keyFor(vaultId, path);
  const page = pending.get(key) ?? null;
  pending.delete(key);
  return page;
}

/** The words to mark after the page is shown. */
export function takePdfWords(vaultId: string, path: string) {
  const key = keyFor(vaultId, path);
  const wanted = words.get(key);
  words.delete(key);
  return wanted;
}

/** Splits `file.pdf#page=3` into a path and page, or null for other links. */
export function pdfPageLink(
  href: string,
): { path: string; page: number } | null {
  const hash = href.indexOf("#");
  if (hash < 0) return null;
  const path = href.slice(0, hash);
  if (!/\.pdf$/i.test(path)) return null;
  const page = Number(new URLSearchParams(href.slice(hash + 1)).get("page"));
  return Number.isInteger(page) && page > 0 ? { path, page } : null;
}
