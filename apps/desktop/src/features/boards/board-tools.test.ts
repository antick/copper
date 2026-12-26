import { describe, expect, it } from "vitest";
import { childPlace, siblingPlace } from "@/features/boards/board-branch";
import {
  boundsOf,
  cloneCards,
  copyCards,
  readCards,
} from "@/features/boards/board-clipboard";
import { alignBox } from "@/features/boards/board-guides";
import { pictureArea } from "@/features/boards/board-picture";

const card = (id: string, x: number, y: number) => ({
  id,
  type: "text",
  text: id,
  x,
  y,
  width: 100,
  height: 50,
});

describe("copied cards", () => {
  const board = {
    nodes: [card("a", 0, 0), card("b", 200, 40), card("c", 400, 0)],
    edges: [
      { id: "ab", fromNode: "a", toNode: "b", label: "then" },
      { id: "bc", fromNode: "b", toNode: "c" },
    ],
  };
  it("keep the arrows between them and get ids of their own", () => {
    const text = copyCards(board, new Set(["a", "b"])) ?? "";
    const cards = readCards(text);
    if (!cards) throw new Error("Nothing was copied");
    expect(boundsOf(cards.nodes)).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 90,
    });
    const { nodes, edges } = cloneCards(cards, { x: 10, y: 20 });
    expect(nodes.map(({ x, y, text }) => [x, y, text])).toEqual([
      [10, 20, "a"],
      [210, 60, "b"],
    ]);
    expect(nodes.some(({ id }) => id === "a" || id === "b")).toBe(false);
    expect(edges).toEqual([
      {
        id: expect.not.stringMatching(/^ab$/),
        fromNode: nodes[0].id,
        toNode: nodes[1].id,
        label: "then",
      },
    ]);
  });
  it("are not any other text", () => {
    expect(copyCards(board, new Set())).toBeNull();
    for (const text of ["hello", "{", '{"a":1}', '{"nodes":[{"id":1}]}'])
      expect(readCards(text)).toBeNull();
  });
});

describe("guides", () => {
  const other = { x: 100, y: 100, width: 100, height: 50 };
  it("bring a card in line with another one", () => {
    const found = alignBox(
      { x: 104, y: 300, width: 60, height: 20 },
      [other],
      6,
    );
    expect(found).toMatchObject({ x: -4, y: 0 });
    expect(found.guides).toEqual([{ axis: "x", at: 100, from: 100, to: 320 }]);
  });
  it("line up middles, and nothing that is too far", () => {
    expect(
      alignBox({ x: 122, y: 300, width: 60, height: 20 }, [other], 6).x,
    ).toBe(-2);
    expect(
      alignBox({ x: 220, y: 300, width: 60, height: 20 }, [other], 6),
    ).toEqual({ x: 0, y: 0, guides: [] });
  });
});

it("puts new cards where nothing is", () => {
  const parent = { x: 0, y: 0, width: 200, height: 80 };
  const first = childPlace(parent, [parent]);
  expect(first).toEqual({ x: 280, y: 0, width: 200, height: 80 });
  expect(childPlace(parent, [parent, first]).y).toBe(104);
  expect(siblingPlace(first, [parent, first])).toMatchObject({
    x: 280,
    y: 104,
  });
});

it("puts pen strokes and every card in a picture", () => {
  expect(pictureArea([], [])).toBeNull();
  expect(
    pictureArea(
      [{ x: 0, y: 0, width: 100, height: 50 }],
      [{ id: "s", size: 4, points: [[-100, 200, 0.5]] }],
    ),
  ).toEqual({ x: -144, y: -40, width: 284, height: 284 });
});
