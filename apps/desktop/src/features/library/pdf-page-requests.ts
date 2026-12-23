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
}

const pending = new Map<string, number>();
const keyFor = (vaultId: string, path: string) =>
  JSON.stringify([vaultId, path]);

export function requestPdfPage(request: PdfPageRequest) {
  pending.set(keyFor(request.vaultId, request.path), request.page);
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
