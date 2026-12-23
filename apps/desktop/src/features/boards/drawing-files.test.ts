import { expect, it } from "vitest";
import {
  EMPTY_BOARD,
  EMPTY_SKETCH,
  uniqueDrawingPath,
} from "@/features/boards/drawing-files";

it("names new drawings uniquely in their folder", () => {
  const existing = new Set([
    "Plans/untitled board.canvas",
    "Untitled sketch.excalidraw",
  ]);
  expect(uniqueDrawingPath("canvas", "Plans", existing)).toBe(
    "Plans/Untitled board 2.canvas",
  );
  expect(uniqueDrawingPath("sketch", "", existing)).toBe(
    "Untitled sketch 2.excalidraw",
  );
  expect(uniqueDrawingPath("canvas", "", existing)).toBe(
    "Untitled board.canvas",
  );
});

it("starts from valid empty files", () => {
  expect(JSON.parse(EMPTY_BOARD)).toEqual({ nodes: [], edges: [] });
  expect(JSON.parse(EMPTY_SKETCH)).toMatchObject({
    type: "excalidraw",
    version: 2,
    elements: [],
  });
});
