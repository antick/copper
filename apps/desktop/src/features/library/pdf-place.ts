import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";

/** What a PDF view shows, so that it can show the same again. */
export interface PdfPlace {
  page: number;
  /** Corner of the view on that page, as parts of its width and height. */
  x: number;
  y: number;
  /** Zoom, or a fit such as `page-width`. */
  scale?: string;
}

export function pageElement(
  container: Element | null | undefined,
  page: number,
): HTMLElement | null {
  return (
    container?.querySelector<HTMLElement>(
      `.page[data-page-number="${page}"]`,
    ) ?? null
  );
}

export function currentPlace(
  viewer: PDFViewer,
  container: HTMLElement,
): PdfPlace {
  const page = viewer.currentPageNumber;
  const scale = viewer.currentScaleValue;
  const view = container.getBoundingClientRect();
  const rect = pageElement(container, page)?.getBoundingClientRect();
  if (!rect?.width || !rect.height) return { page, x: 0, y: 0, scale };
  return {
    page,
    x: (view.left - rect.left) / rect.width,
    y: (view.top - rect.top) / rect.height,
    scale,
  };
}

export function showPlace(
  viewer: PDFViewer,
  container: HTMLElement,
  place: PdfPlace,
) {
  if (place.scale && place.scale !== viewer.currentScaleValue)
    viewer.currentScaleValue = place.scale;
  // The file can be shorter than it was.
  const page = Math.min(place.page, viewer.pagesCount);
  viewer.currentPageNumber = page;
  const rect = pageElement(container, page)?.getBoundingClientRect();
  if (!rect?.height || page !== place.page) return;
  const view = container.getBoundingClientRect();
  container.scrollTop += rect.top - view.top + place.y * rect.height;
  container.scrollLeft += rect.left - view.left + place.x * rect.width;
}

export const samePlace = (a: PdfPlace, b: PdfPlace) =>
  a.page === b.page && Math.abs(a.y - b.y) < 0.01;
