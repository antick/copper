import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PageArea } from "./pdf-area";

/** Where a link leads: a name in the file, or a page and a place on it. */
export type PdfTarget = string | unknown[];

export interface PdfDestination {
  page: number;
  place: unknown[];
}

/** The page of a link or a contents entry, or null when it leads nowhere. */
export async function findDestination(
  pdf: PDFDocumentProxy,
  target: PdfTarget | null | undefined,
): Promise<PdfDestination | null> {
  try {
    const place =
      typeof target === "string" ? await pdf.getDestination(target) : target;
    const [page] = place ?? [];
    if (!place || page === undefined || page === null) return null;
    const number =
      typeof page === "number"
        ? page + 1
        : (await pdf.getPageIndex(
            page as Parameters<typeof pdf.getPageIndex>[0],
          )) + 1;
    return number > 0 && number <= pdf.numPages
      ? { page: number, place }
      : null;
  } catch {
    return null;
  }
}

interface Shape {
  width: number;
  height: number;
  convertToViewportPoint(x: number, y: number): number[];
}

/** A preview shows this part of the page's width. */
const WIDTH = 0.8;
/** Height of a preview compared with its width. */
export const PREVIEW_RATIO = 0.56;

const between = (value: number, least: number, most: number) =>
  Math.max(least, Math.min(most, value));

/** The part of a page around a destination, for a small picture of it. */
export function areaAround(place: readonly unknown[], page: Shape): PageArea {
  const kind = (place[1] as { name?: string } | undefined)?.name ?? "Fit";
  const number = (value: unknown) => (typeof value === "number" ? value : null);
  const wholeWidth = !["XYZ", "FitR", "FitV", "FitBV"].includes(kind);
  let left: number | null = null;
  let top: number | null = null;
  let part = wholeWidth ? 1 : WIDTH;
  if (kind === "XYZ" || kind === "FitR") {
    left = number(place[2]);
    top = number(place[kind === "XYZ" ? 3 : 5]);
  } else if (kind === "FitH" || kind === "FitBH") top = number(place[2]);
  else if (kind === "FitV" || kind === "FitBV") left = number(place[2]);
  const [x, y] = page.convertToViewportPoint(left ?? 0, top ?? 0);
  if (kind === "FitR") {
    const [right] = page.convertToViewportPoint(
      number(place[4]) ?? 0,
      number(place[3]) ?? 0,
    );
    part = between((Math.abs(right - x) / page.width) * 1.1, 0.3, 1);
  }
  const width = Math.round(part * 1000);
  const height = Math.min(
    1000,
    Math.round((width * page.width * PREVIEW_RATIO) / page.height),
  );
  const at = (
    value: number | null,
    point: number,
    size: number,
    own: number,
  ) =>
    value === null
      ? 0
      : // A little of what comes before shows where the place is.
        Math.round(between((point / size) * 1000 - own * 0.1, 0, 1000 - own));
  return {
    x: at(left, x, page.width, width),
    y: at(top, y, page.height, height),
    width,
    height,
  };
}
