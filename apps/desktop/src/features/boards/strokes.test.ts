import { expect, it } from "vitest";
import { hitsStroke, strokePath } from "@/features/boards/strokes";

const stroke = {
  id: "s",
  size: 4,
  points: [
    [0, 0, 0.5],
    [50, 0, 0.5],
    [100, 40, 0.5],
  ] as [number, number, number][],
};

it("draws a closed outline path", () => {
  const d = strokePath(stroke);
  expect(d.startsWith("M ")).toBe(true);
  expect(d.endsWith(" Z")).toBe(true);
  expect(strokePath({ size: 4, points: [] })).toBe("");
});

it("hits points near the line and misses far ones", () => {
  expect(hitsStroke(stroke, 25, 3)).toBe(true);
  expect(hitsStroke(stroke, 75, 20)).toBe(true);
  expect(hitsStroke(stroke, 25, 30)).toBe(false);
  expect(hitsStroke({ ...stroke, points: [[10, 10, 0.5]] }, 12, 12)).toBe(true);
});
