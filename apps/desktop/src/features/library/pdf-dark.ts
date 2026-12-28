import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { PageArea } from "./pdf-area";
import type { PdfLine } from "./pdf-lines";

/**
 * Dark pages. CSS turns the light and dark of a drawn page around and leaves
 * its photos out, so only the view changes. This finds where the photos are.
 */

/** Width of the drawing that tells where photos are and what is a scan. */
const SAMPLE_WIDTH = 900;
/** Holes end inside their photo, so no bright line shows around it. */
const EDGE = 0.0004;
/** Pictures below this part of a page's width or height are signs. */
const SMALLEST = 0.03;
const MOST = 60;

const overlap = (a: PdfLine, b: PdfLine) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

/** Boxes of pictures from three corners each. Overlapping ones become one. */
export function pictureBoxes(corners: ArrayLike<number>): PdfLine[] {
  const boxes: PdfLine[] = [];
  for (let at = 0; at + 5 < corners.length; at += 6) {
    const [ax, ay, bx, by, cx, cy] = Array.from({ length: 6 }, (_, index) =>
      Number(corners[at + index]),
    );
    const xs = [ax, bx, cx, bx + cx - ax];
    const ys = [ay, by, cy, by + cy - ay];
    const clip = (value: number) => Math.min(1, Math.max(0, value));
    const left = clip(Math.min(...xs));
    const top = clip(Math.min(...ys));
    let box: PdfLine = {
      left,
      top,
      width: clip(Math.max(...xs)) - left,
      height: clip(Math.max(...ys)) - top,
    };
    if (!(box.width > 0 && box.height > 0)) continue;
    // Some programs save a photo in strips.
    for (;;) {
      const other = boxes.findIndex((item) => overlap(item, box));
      if (other < 0) break;
      const [near] = boxes.splice(other, 1);
      const x = Math.min(box.left, near.left);
      const y = Math.min(box.top, near.top);
      box = {
        left: x,
        top: y,
        width: Math.max(box.left + box.width, near.left + near.width) - x,
        height: Math.max(box.top + box.height, near.top + near.height) - y,
      };
    }
    boxes.push(box);
  }
  return boxes
    .filter(({ width, height }) => width >= SMALLEST && height >= SMALLEST)
    .slice(0, MOST);
}

/**
 * True for a picture on white, such as a scanned page or a chart. It turns
 * dark with the page, because a bright sheet in the dark is no help.
 */
export function isPaper(pixels: ArrayLike<number>): boolean {
  let light = 0;
  let count = 0;
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    count += 1;
    const [red, green, blue] = [pixels[at], pixels[at + 1], pixels[at + 2]];
    if (Math.min(red, green, blue) > 200) light += 1;
  }
  return count > 0 && light / count > 0.55;
}

const FULL = "linear-gradient(#000 0 0)";

/**
 * A CSS mask over a page, or a part of it, with a hole for each photo. The
 * layers take each other away, so it goes with `mask-composite: exclude`.
 */
export function aroundPhotos(
  photos: readonly PdfLine[],
  area: PageArea = { x: 0, y: 0, width: 1000, height: 1000 },
): string {
  /** CSS places a layer by the room that is left beside it. */
  const place = (start: number, size: number) => {
    const part = Math.abs(1 - size) < 0.0001 ? 0.9999 : size;
    return [(start / (1 - part)) * 100, part * 100].map(
      (value) => `${Number(value.toFixed(3))}%`,
    );
  };
  const holes = photos.map(({ left, top, width, height }) => {
    const [x, across] = place(
      ((left + EDGE) * 1000 - area.x) / area.width,
      ((width - 2 * EDGE) * 1000) / area.width,
    );
    const [y, down] = place(
      ((top + EDGE) * 1000 - area.y) / area.height,
      ((height - 2 * EDGE) * 1000) / area.height,
    );
    return `${FULL} ${x} ${y} / ${across} ${down} no-repeat`;
  });
  return [...holes, FULL].join(", ");
}

async function findPhotos(page: PDFPageProxy): Promise<PdfLine[]> {
  const full = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: SAMPLE_WIDTH / full.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return [];
  await page.render({
    canvas,
    // With its own context the drawing stays here, where it can be read.
    canvasContext: context,
    viewport,
    recordImages: true,
  }).promise;
  return pictureBoxes(page.imageCoordinates ?? []).filter((box) => {
    const { data } = context.getImageData(
      Math.floor(box.left * canvas.width),
      Math.floor(box.top * canvas.height),
      Math.max(1, Math.floor(box.width * canvas.width)),
      Math.max(1, Math.floor(box.height * canvas.height)),
    );
    return !isPaper(data);
  });
}

const known = new WeakMap<PDFDocumentProxy, Map<number, Promise<PdfLine[]>>>();

/** Photos of a page. When they can't be found, the whole page turns dark. */
export function pagePhotos(
  pdf: PDFDocumentProxy,
  pageNumber: number,
): Promise<PdfLine[]> {
  const pages = known.get(pdf) ?? new Map<number, Promise<PdfLine[]>>();
  known.set(pdf, pages);
  const found =
    pages.get(pageNumber) ??
    pdf
      .getPage(pageNumber)
      .then(findPhotos)
      .catch(() => {
        pages.delete(pageNumber);
        return [];
      });
  pages.set(pageNumber, found);
  return found;
}
