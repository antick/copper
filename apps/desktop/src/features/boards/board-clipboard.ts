import {
  type CanvasDocument,
  type CanvasEdge,
  type CanvasNode,
  newId,
  parseCanvas,
} from "@/features/boards/json-canvas";

type Cards = Pick<CanvasDocument, "nodes" | "edges">;

/** Some cards with the arrows between them, as JSON Canvas text. */
export function copyCards(
  document: Cards,
  ids: ReadonlySet<string>,
): string | null {
  const nodes = document.nodes.filter(({ id }) => ids.has(id));
  if (!nodes.length) return null;
  const edges = document.edges.filter(
    ({ fromNode, toNode }) => ids.has(fromNode) && ids.has(toNode),
  );
  return JSON.stringify({ nodes, edges }, null, 2);
}

/** Cards in copied text, or null when it is any other text. */
export function readCards(text: string): Cards | null {
  if (!/^\s*\{/.test(text)) return null;
  try {
    const { nodes, edges } = parseCanvas(text);
    return nodes.length ? { nodes, edges } : null;
  } catch {
    return null;
  }
}

export function boundsOf(
  nodes: readonly Pick<CanvasNode, "x" | "y" | "width" | "height">[],
) {
  const left = Math.min(...nodes.map(({ x }) => x));
  const top = Math.min(...nodes.map(({ y }) => y));
  return {
    x: left,
    y: top,
    width: Math.max(...nodes.map(({ x, width }) => x + width)) - left,
    height: Math.max(...nodes.map(({ y, height }) => y + height)) - top,
  };
}

/** Copies with ids of their own, moved by a distance. */
export function cloneCards(
  { nodes, edges }: Cards,
  by: { x: number; y: number },
): Cards {
  const ids = new Map(nodes.map(({ id }) => [id, newId()]));
  return {
    nodes: nodes.map((node) => ({
      ...node,
      id: ids.get(node.id) as string,
      x: Math.round(node.x + by.x),
      y: Math.round(node.y + by.y),
    })),
    edges: edges.map(
      (edge): CanvasEdge => ({
        ...edge,
        id: newId(),
        fromNode: ids.get(edge.fromNode) as string,
        toNode: ids.get(edge.toNode) as string,
      }),
    ),
  };
}
