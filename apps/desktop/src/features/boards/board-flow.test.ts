import { expect, it } from "vitest";
import {
  cardsInside,
  toCanvasDocument,
  toFlowEdges,
  toFlowNodes,
} from "@/features/boards/board-flow";
import { parseCanvas } from "@/features/boards/json-canvas";

const document = parseCanvas(
  JSON.stringify({
    nodes: [
      {
        id: "g",
        type: "group",
        label: "Ideas",
        x: 0,
        y: 0,
        width: 500,
        height: 400,
      },
      {
        id: "a",
        type: "text",
        text: "A",
        x: 20,
        y: 40,
        width: 100,
        height: 60,
        color: "3",
      },
      {
        id: "b",
        type: "link",
        url: "https://a.dev",
        x: 600,
        y: 0,
        width: 200,
        height: 80,
      },
      {
        id: "z",
        type: "custom",
        x: 0,
        y: 500,
        width: 10,
        height: 10,
        extra: true,
      },
    ],
    edges: [
      {
        id: "e",
        fromNode: "a",
        fromSide: "right",
        toNode: "b",
        toSide: "left",
        toEnd: "arrow",
        label: "see",
      },
    ],
    custom: 1,
  }),
);

it("round-trips a board through React Flow", () => {
  const nodes = toFlowNodes(document);
  const edges = toFlowEdges(document);
  expect(nodes.map((node) => node.type)).toEqual([
    "group",
    "text",
    "link",
    "unknown",
  ]);
  expect(nodes[0]?.zIndex).toBe(-1);
  expect(edges[0]).toMatchObject({
    source: "a",
    sourceHandle: "right",
    target: "b",
    targetHandle: "left",
    label: "see",
  });
  const moved = nodes.map((node) =>
    node.id === "a" ? { ...node, position: { x: 30.4, y: 50.6 } } : node,
  );
  const back = toCanvasDocument(document, moved, edges);
  expect(back.custom).toBe(1);
  expect(back.nodes[1]).toMatchObject({
    id: "a",
    x: 30,
    y: 51,
    color: "3",
    text: "A",
  });
  expect(back.nodes[3]).toMatchObject({ type: "custom", extra: true });
  expect(back.edges[0]).toEqual(document.edges[0]);
});

it("writes new arrows with an arrow head and drops cleared labels", () => {
  const nodes = toFlowNodes(document);
  const back = toCanvasDocument(document, nodes, [
    {
      id: "n",
      type: "board",
      source: "a",
      target: "b",
      sourceHandle: "bottom",
      targetHandle: null,
      label: "",
    },
  ]);
  expect(back.edges).toEqual([
    { id: "n", fromNode: "a", toNode: "b", fromSide: "bottom", toEnd: "arrow" },
  ]);
});

it("finds the cards inside a group", () => {
  const nodes = toFlowNodes(document);
  const group = nodes[0];
  expect(group && cardsInside(group, nodes)).toEqual(["a"]);
});
