import type { PDFDocumentProxy } from "pdfjs-dist";
import { expect, it } from "vitest";
import {
  areaAround,
  findDestination,
} from "@/features/library/pdf-destination";

const pdf = {
  numPages: 9,
  getDestination: async (name: string) =>
    name === "fig" ? [{ num: 7 }, { name: "XYZ" }, 60, 700, null] : null,
  getPageIndex: async ({ num }: { num: number }) => {
    if (num !== 7) throw new Error("no such page");
    return 8;
  },
} as unknown as PDFDocumentProxy;

it("finds the page of a name, a reference or a number", async () => {
  expect(await findDestination(pdf, "fig")).toMatchObject({ page: 9 });
  expect(await findDestination(pdf, [2, { name: "Fit" }])).toMatchObject({
    page: 3,
  });
});

it("gives nothing for a link that leads nowhere", async () => {
  for (const target of ["lost", [{ num: 1 }], [40], [], null, undefined])
    expect(await findDestination(pdf, target)).toBeNull();
});

const page = {
  width: 600,
  height: 800,
  // PDFs count from the bottom of the page.
  convertToViewportPoint: (x: number, y: number) => [x, 800 - y],
};

it("shows the part of the page around the place", () => {
  const area = areaAround([0, { name: "XYZ" }, 60, 400, null], page);
  expect(area.width).toBe(800);
  // Half way down the page, with a little before it.
  expect(area.y).toBeLessThan(500);
  expect(area.y + area.height).toBeGreaterThan(700);
});

it("stays on the page for every kind of place", () => {
  for (const place of [
    [0, { name: "XYZ" }, 590, 2, null],
    [0, { name: "XYZ" }, null, null, null],
    [0, { name: "Fit" }],
    [0, { name: "FitH" }, 10],
    [0, { name: "FitV" }, 500],
    [0, { name: "FitR" }, 100, 200, 400, 500],
    [0],
  ]) {
    const { x, y, width, height } = areaAround(place, page);
    expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
    expect(Math.min(width, height)).toBeGreaterThan(0);
    expect(x + width).toBeLessThanOrEqual(1000);
    expect(y + height).toBeLessThanOrEqual(1000);
  }
  expect(areaAround([0, { name: "Fit" }], page)).toMatchObject({ x: 0, y: 0 });
});
