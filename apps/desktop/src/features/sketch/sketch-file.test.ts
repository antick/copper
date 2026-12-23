import { expect, it } from "vitest";
import { EMPTY_SKETCH } from "@/features/boards/drawing-files";
import { parseSketch, SketchParseError } from "@/features/sketch/sketch-file";

it("reads Excalidraw files", () => {
  expect(parseSketch(EMPTY_SKETCH)).toEqual({
    elements: [],
    appState: { gridSize: 20, viewBackgroundColor: "#ffffff" },
    files: {},
  });
  const scene = parseSketch(
    JSON.stringify({
      type: "excalidraw",
      version: 2,
      elements: [{ id: "a", type: "rectangle" }],
    }),
  );
  expect(scene.elements).toHaveLength(1);
  expect(parseSketch("")).toEqual({ elements: [], appState: {}, files: {} });
});

it("explains files that are not sketches", () => {
  expect(() => parseSketch("{")).toThrow(SketchParseError);
  expect(() => parseSketch(JSON.stringify({ nodes: [] }))).toThrow(
    "This file is not an Excalidraw sketch.",
  );
  expect(() =>
    parseSketch(JSON.stringify({ type: "excalidraw", elements: {} })),
  ).toThrow("The sketch's elements must be a list.");
});
