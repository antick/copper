import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";

/** A box on a page, in thousandths of the page's width and height. */
export interface PageArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

const WHOLE = 1000;
/** Pictures are sharp on dense screens, and small enough for a note. */
const MAX_SCALE = 3;
const MAX_PIXELS = 6_000_000;

export const areaText = ({ x, y, width, height }: PageArea) =>
  [x, y, width, height].join(",");

/** Reads `area=120,340,400,200`, or null when it is not a box on a page. */
export function parseArea(text: string | null): PageArea | null {
  const [x, y, width, height, ...rest] = (text ?? "").split(",").map(Number);
  const valid =
    !rest.length &&
    [x, y, width, height].every((value) => Number.isInteger(value)) &&
    x >= 0 &&
    y >= 0 &&
    width > 0 &&
    height > 0 &&
    x + width <= WHOLE &&
    y + height <= WHOLE;
  return valid ? { x, y, width, height } : null;
}

interface Point {
  x: number;
  y: number;
}

/** The box between two points on screen, cut to the page. */
export function areaBetween(
  a: Point,
  b: Point,
  page: { left: number; top: number; width: number; height: number },
): PageArea | null {
  const across = (value: number) =>
    Math.round(
      Math.min(1, Math.max(0, (value - page.left) / page.width)) * WHOLE,
    );
  const down = (value: number) =>
    Math.round(
      Math.min(1, Math.max(0, (value - page.top) / page.height)) * WHOLE,
    );
  const x = across(Math.min(a.x, b.x));
  const y = down(Math.min(a.y, b.y));
  const width = across(Math.max(a.x, b.x)) - x;
  const height = down(Math.max(a.y, b.y)) - y;
  // A click is not a box.
  return width * page.width < 6 * WHOLE || height * page.height < 6 * WHOLE
    ? null
    : { x, y, width, height };
}

export const areaStyle = ({ x, y, width, height }: PageArea) => ({
  left: `${x / 10}%`,
  top: `${y / 10}%`,
  width: `${width / 10}%`,
  height: `${height / 10}%`,
});

/** Draws a part of a page again, so its picture does not depend on the zoom. */
export async function areaPicture(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  area: PageArea,
): Promise<File> {
  const page = await pdf.getPage(pageNumber);
  const full = page.getViewport({ scale: 1 });
  const width = (full.width * area.width) / WHOLE;
  const height = (full.height * area.height) / WHOLE;
  const scale = Math.min(MAX_SCALE, Math.sqrt(MAX_PIXELS / (width * height)));
  const canvas = document.createElement("canvas");
  await drawArea(page, area, canvas, scale).promise;
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("The area could not be drawn.");
  return new File([blob], "image.png", { type: "image/png" });
}

/** Draws a part of a page on a canvas, which takes the size of the part. */
export function drawArea(
  page: PDFPageProxy,
  area: PageArea,
  canvas: HTMLCanvasElement,
  scale: number,
): RenderTask {
  const viewport = page.getViewport({ scale });
  canvas.width = Math.max(1, Math.round((viewport.width * area.width) / WHOLE));
  canvas.height = Math.max(
    1,
    Math.round((viewport.height * area.height) / WHOLE),
  );
  return page.render({
    canvas,
    viewport,
    transform: [
      1,
      0,
      0,
      1,
      (-viewport.width * area.x) / WHOLE,
      (-viewport.height * area.y) / WHOLE,
    ],
  });
}
