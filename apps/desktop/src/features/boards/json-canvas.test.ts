import { describe, expect, it } from "vitest";
import {
  CanvasParseError,
  colorValue,
  newId,
  parseCanvas,
  renameInCanvas,
  serializeCanvas,
} from "@/features/boards/json-canvas";

const BOARD = {
  nodes: [
    {
      id: "a",
      type: "text",
      text: "# Hi",
      x: 0,
      y: 0,
      width: 200,
      height: 80,
      extra: { keep: 1 },
    },
    {
      id: "b",
      type: "file",
      file: "Notes/plan.md",
      x: 300,
      y: 0,
      width: 240,
      height: 120,
    },
    {
      id: "c",
      type: "future-card",
      x: 0,
      y: 200,
      width: 100,
      height: 100,
      payload: "x",
    },
  ],
  edges: [
    {
      id: "e1",
      fromNode: "a",
      fromSide: "right",
      toNode: "b",
      toSide: "left",
      label: "next",
      style: "dashed",
    },
    { id: "e2", fromNode: "a", toNode: "missing" },
  ],
  metadata: { app: "other" },
};

describe("JSON Canvas", () => {
  it("keeps unknown fields and node types through a round trip", () => {
    const parsed = parseCanvas(JSON.stringify(BOARD));
    const again = JSON.parse(serializeCanvas(parsed));
    expect(again.metadata).toEqual({ app: "other" });
    expect(again.nodes[0].extra).toEqual({ keep: 1 });
    expect(again.nodes[2]).toMatchObject({ type: "future-card", payload: "x" });
    expect(again.edges).toEqual([BOARD.edges[0]]);
    expect(again).not.toHaveProperty("copperStrokes");
  });

  it("writes strokes only when there are some", () => {
    const parsed = parseCanvas(JSON.stringify(BOARD));
    parsed.copperStrokes = [{ id: "s", size: 4, points: [[1, 2, 0.5]] }];
    expect(JSON.parse(serializeCanvas(parsed)).copperStrokes).toHaveLength(1);
  });

  it("explains invalid boards", () => {
    expect(() => parseCanvas("{")).toThrow(CanvasParseError);
    expect(() => parseCanvas("[]")).toThrow("The board must be a JSON object.");
    expect(() =>
      parseCanvas(JSON.stringify({ nodes: [{ id: "a", type: "text" }] })),
    ).toThrow("Card 1 needs an id, a type, a position and a size.");
    expect(parseCanvas("")).toEqual({ nodes: [], edges: [] });
  });

  it("follows renamed files and folders", () => {
    const parsed = parseCanvas(JSON.stringify(BOARD));
    expect(
      renameInCanvas(parsed, "Notes/plan.md", "Notes/roadmap.md")?.nodes[1],
    ).toMatchObject({ file: "Notes/roadmap.md" });
    expect(
      renameInCanvas(parsed, "Notes", "Archive/Notes")?.nodes[1],
    ).toMatchObject({ file: "Archive/Notes/plan.md" });
    expect(renameInCanvas(parsed, "Other.md", "x.md")).toBeNull();
  });

  it("maps preset and hex colors and makes ids", () => {
    expect(colorValue("3")).toBe("#ffc53d");
    expect(colorValue("#123abc")).toBe("#123abc");
    expect(colorValue("red")).toBeUndefined();
    expect(newId()).toMatch(/^[0-9a-f]{16}$/);
  });
});
