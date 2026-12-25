import { type Edge, MarkerType, type Node } from "@xyflow/react";
import {
  type CanvasDocument,
  type CanvasEdge,
  type CanvasNode,
  colorValue,
  isSide,
  type Side,
} from "@/features/boards/json-canvas";

export type BoardCardType = "text" | "file" | "link" | "group" | "unknown";

export interface BoardNodeData extends Record<string, unknown> {
  card: CanvasNode;
}

export interface BoardEdgeData extends Record<string, unknown> {
  edge: CanvasEdge;
}

export type BoardNode = Node<BoardNodeData, BoardCardType>;
export type BoardEdge = Edge<BoardEdgeData, "board">;

const KNOWN = new Set(["text", "file", "link", "group"]);

export function toFlowNodes(document: CanvasDocument): BoardNode[] {
  return document.nodes.map((card) => ({
    id: card.id,
    type: (KNOWN.has(card.type) ? card.type : "unknown") as BoardCardType,
    position: { x: card.x, y: card.y },
    width: card.width,
    height: card.height,
    // Groups sit behind the cards they frame.
    zIndex: card.type === "group" ? -1 : 0,
    data: { card },
  }));
}

/** React Flow arrowheads for a JSON Canvas edge's ends and color. */
export function edgeMarkers(
  edge: CanvasEdge,
): Pick<BoardEdge, "markerStart" | "markerEnd"> {
  const marker = {
    type: MarkerType.ArrowClosed,
    width: 18,
    height: 18,
    ...(colorValue(edge.color) ? { color: colorValue(edge.color) } : {}),
  };
  return {
    markerEnd: (edge.toEnd ?? "arrow") === "arrow" ? marker : undefined,
    markerStart: edge.fromEnd === "arrow" ? marker : undefined,
  };
}

export function toFlowEdges(document: CanvasDocument): BoardEdge[] {
  return document.edges.map((edge) => ({
    id: edge.id,
    type: "board",
    source: edge.fromNode,
    target: edge.toNode,
    sourceHandle: edge.fromSide ?? null,
    targetHandle: edge.toSide ?? null,
    label: edge.label,
    ...edgeMarkers(edge),
    data: { edge },
  }));
}

/** Writes positions, sizes and connections from React Flow back to cards. */
export function toCanvasDocument(
  base: CanvasDocument,
  nodes: BoardNode[],
  edges: BoardEdge[],
): CanvasDocument {
  return {
    ...base,
    nodes: nodes.map((node) => ({
      ...node.data.card,
      id: node.id,
      x: Math.round(node.position.x),
      y: Math.round(node.position.y),
      width: Math.round(
        node.measured?.width ?? node.width ?? node.data.card.width,
      ),
      height: Math.round(
        node.measured?.height ?? node.height ?? node.data.card.height,
      ),
    })),
    edges: edges.map((edge) => {
      const card: CanvasEdge = {
        ...(edge.data?.edge ?? { toEnd: "arrow" }),
        id: edge.id,
        fromNode: edge.source,
        toNode: edge.target,
      };
      setSide(card, "fromSide", edge.sourceHandle);
      setSide(card, "toSide", edge.targetHandle);
      if (typeof edge.label === "string" && edge.label) card.label = edge.label;
      else delete card.label;
      return card;
    }),
  };
}

function setSide(
  edge: CanvasEdge,
  key: "fromSide" | "toSide",
  side: string | null | undefined,
) {
  if (isSide(side)) edge[key] = side as Side;
  else delete edge[key];
}

/** Cards whose bounds lie inside a group, which move with it. */
export function cardsInside(group: BoardNode, nodes: BoardNode[]): string[] {
  const width = group.measured?.width ?? group.width ?? 0;
  const height = group.measured?.height ?? group.height ?? 0;
  const left = group.position.x;
  const top = group.position.y;
  return nodes
    .filter((node) => {
      if (node.id === group.id) return false;
      const w = node.measured?.width ?? node.width ?? 0;
      const h = node.measured?.height ?? node.height ?? 0;
      return (
        node.position.x >= left &&
        node.position.y >= top &&
        node.position.x + w <= left + width &&
        node.position.y + h <= top + height
      );
    })
    .map((node) => node.id);
}
