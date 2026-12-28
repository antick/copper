import type { PDFDocumentProxy } from "pdfjs-dist";
import { afterEach, expect, it, vi } from "vitest";
import {
  aroundPhotos,
  isPaper,
  pagePhotos,
  pictureBoxes,
} from "@/features/library/pdf-dark";

/** Top left, bottom left and top right corner. */
const corners = (left: number, top: number, right: number, bottom: number) => [
  left,
  top,
  left,
  bottom,
  right,
  top,
];
const pixels = (...colors: [number, number, number][]) =>
  colors.flatMap((color) => [...color, 255]);

afterEach(() => vi.restoreAllMocks());

it("finds pictures, joins strips of one photo and leaves out signs", () => {
  const boxes = pictureBoxes([
    ...corners(0.1, 0.1, 0.5, 0.21),
    ...corners(0.1, 0.2, 0.5, 0.3),
    ...corners(0.7, 0.7, 0.71, 0.71),
    ...corners(0.6, 0.8, 1.4, 1.2),
  ]);
  expect(boxes).toHaveLength(2);
  expect(boxes[0].height).toBeCloseTo(0.2);
  // Only what is on the page counts.
  expect(boxes[1].left + boxes[1].width).toBeCloseTo(1);
  expect(pictureBoxes([])).toEqual([]);
});

it("tells a scan or a chart on white from a photo", () => {
  const white: [number, number, number] = [244, 238, 225];
  const sky: [number, number, number] = [90, 140, 220];
  expect(isPaper(pixels(white, white, [20, 20, 20]))).toBe(true);
  expect(isPaper(pixels(white, sky, sky))).toBe(false);
  expect(isPaper([])).toBe(false);
});

it("makes a mask with a hole for each photo, also in a part of a page", () => {
  const full = "linear-gradient(#000 0 0)";
  expect(aroundPhotos([])).toBe(full);
  const photo = { left: 0.25, top: 0.5, width: 0.5, height: 0.25 };
  const [hole, rest] = aroundPhotos([photo]).split(", ");
  expect(rest).toBe(full);
  const numbers = (text: string) =>
    [...text.matchAll(/(-?[\d.]+)%/g)].map(([, value]) => Number(value));
  const [x, y, width, height] = numbers(hole);
  expect(width).toBeCloseTo(50, 0);
  expect(height).toBeCloseTo(25, 0);
  // Room beside it: half of the width, of which half is on the left.
  expect(x).toBeCloseTo(50, 0);
  expect(y).toBeCloseTo((50 / 75) * 100, 0);
  // The photo fills this part of the page.
  const part = numbers(
    aroundPhotos([photo], { x: 250, y: 500, width: 500, height: 250 }),
  );
  expect(part.every(Number.isFinite)).toBe(true);
  expect(part[2]).toBeGreaterThan(99);
});

it("keeps photos and darkens scans, and asks each page once", async () => {
  const context = {
    getImageData: (left: number) => ({
      data: pixels(left < 300 ? [30, 90, 160] : [250, 250, 250]),
    }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as unknown as RenderingContext,
  );
  const render = vi.fn(() => ({ promise: Promise.resolve() }));
  const getPage = vi.fn(async () => ({
    getViewport: ({ scale }: { scale: number }) => ({
      width: 600 * scale,
      height: 800 * scale,
    }),
    render,
    imageCoordinates: [
      ...corners(0.1, 0.1, 0.4, 0.4),
      ...corners(0.6, 0.1, 0.9, 0.4),
    ],
  }));
  const pdf = { getPage } as unknown as PDFDocumentProxy;
  const [first, second] = await Promise.all([
    pagePhotos(pdf, 1),
    pagePhotos(pdf, 1),
  ]);
  expect(first).toEqual(second);
  expect(first).toHaveLength(1);
  expect(first[0].left).toBeCloseTo(0.1);
  expect(render).toHaveBeenCalledTimes(1);
  expect(render).toHaveBeenCalledWith(
    expect.objectContaining({ recordImages: true }),
  );
});

it("darkens the whole page when its pictures can't be read, and tries again", async () => {
  const getPage = vi.fn().mockRejectedValue(new Error("gone"));
  const pdf = { getPage } as unknown as PDFDocumentProxy;
  expect(await pagePhotos(pdf, 1)).toEqual([]);
  expect(await pagePhotos(pdf, 1)).toEqual([]);
  expect(getPage).toHaveBeenCalledTimes(2);
});
