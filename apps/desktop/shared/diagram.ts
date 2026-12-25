/** Turns a list of boxes and arrows into a board. */

import { fenceTracker } from "./markdown-code";

export type BoxShape = "rectangle" | "ellipse" | "diamond";
export interface DiagramBox {
  id: string;
  text: string;
  shape?: BoxShape;
}
export interface DiagramArrow {
  from: string;
  to: string;
  label?: string;
}
export interface Diagram {
  nodes: DiagramBox[];
  edges: DiagramArrow[];
}

export const MAX_BOXES = 200;
const MAX_ARROWS = 400;
const MAX_TEXT = 500;
const SHAPES: readonly unknown[] = ["rectangle", "ellipse", "diamond"];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function checkSize(boxes: number, arrows: number) {
  if (boxes > MAX_BOXES || arrows > MAX_ARROWS)
    throw new Error(
      `A board can start with up to ${MAX_BOXES} cards and ${MAX_ARROWS} arrows.`,
    );
}

/**
 * Reads `{"nodes": [{"id", "text", "shape"}], "edges": [{"from", "to",
 * "label"}]}`, also with words or a code fence around it.
 */
export function parseDiagram(source: string): Diagram {
  let raw: unknown;
  try {
    raw = JSON.parse(
      source.slice(source.indexOf("{"), source.lastIndexOf("}") + 1),
    );
  } catch {
    throw new Error("The boxes and arrows are not valid JSON.");
  }
  const { nodes, edges = [] } = isRecord(raw) ? raw : {};
  if (!Array.isArray(nodes) || !nodes.length || !Array.isArray(edges))
    throw new Error("The board needs a list of nodes.");
  checkSize(nodes.length, edges.length);
  const ids = new Set<string>();
  const boxes = nodes.map((node, index): DiagramBox => {
    const { id, text, shape } = isRecord(node) ? node : {};
    if (typeof id !== "string" || !id || ids.has(id))
      throw new Error(`Node ${index + 1} needs an id of its own.`);
    if (typeof text !== "string" || !text.trim() || text.length > MAX_TEXT)
      throw new Error(
        `Node ${index + 1} needs a text of up to ${MAX_TEXT} characters.`,
      );
    if (shape !== undefined && !SHAPES.includes(shape))
      throw new Error(
        `Node ${index + 1} can be a rectangle, an ellipse or a diamond.`,
      );
    ids.add(id);
    return {
      id,
      text: text.trim(),
      ...(shape ? { shape: shape as BoxShape } : {}),
    };
  });
  const arrows = edges.map((edge, index): DiagramArrow => {
    const { from, to, label } = isRecord(edge) ? edge : {};
    if (
      typeof from !== "string" ||
      typeof to !== "string" ||
      !ids.has(from) ||
      !ids.has(to) ||
      from === to
    )
      throw new Error(`Edge ${index + 1} needs two different nodes.`);
    if (
      label !== undefined &&
      (typeof label !== "string" || label.length > MAX_TEXT)
    )
      throw new Error(`Edge ${index + 1} has a label that can't be used.`);
    return { from, to, ...(label ? { label } : {}) };
  });
  return { nodes: boxes, edges: arrows };
}

const ITEM = /^(\s*)(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?(\S.*)$/;

/**
 * Reads the nested lists of a note. With more than one item at the top, the
 * title becomes the first box and joins them. Null when there is no list.
 */
export function outlineDiagram(
  markdown: string,
  title: string,
): Diagram | null {
  const inFence = fenceTracker();
  const lines = markdown.split(/\r?\n/);
  let properties = lines[0]?.trimEnd() === "---";
  const nodes: DiagramBox[] = [];
  const edges: DiagramArrow[] = [];
  const parents: { indent: number; id: string }[] = [];
  const top: string[] = [];
  lines.forEach((line, index) => {
    if (properties) {
      if (index && /^(?:---|\.\.\.)\s*$/.test(line)) properties = false;
      return;
    }
    if (inFence(line)) return;
    const [, space = "", text = ""] = ITEM.exec(line) ?? [];
    if (!text || /^(?:[-*_]\s*){3,}$/.test(line.trim())) {
      // Text at the margin ends a list, so the next one starts at the top.
      if (/^\S/.test(line)) parents.length = 0;
      return;
    }
    const indent = space.replaceAll("\t", "    ").length;
    while (parents.length && (parents.at(-1)?.indent ?? 0) >= indent)
      parents.pop();
    const id = `item-${nodes.length + 1}`;
    nodes.push({ id, text: text.trim().slice(0, MAX_TEXT) });
    const parent = parents.at(-1);
    if (parent) edges.push({ from: parent.id, to: id });
    else top.push(id);
    parents.push({ indent, id });
  });
  if (!nodes.length) return null;
  if (top.length > 1) {
    nodes.unshift({ id: "title", text: title });
    edges.unshift(...top.map((to) => ({ from: "title", to })));
  }
  checkSize(nodes.length, edges.length);
  return { nodes, edges };
}

const CARD_WIDTH = 240;
const COLUMN_GAP = 100;
const ROW_GAP = 28;

function sizeOf({ text, shape }: DiagramBox) {
  const lines = text
    .split("\n")
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 26)), 0);
  const height = Math.max(60, lines * 24 + 36);
  // Round and pointed shapes have less room for text.
  if (shape === "diamond")
    return { width: CARD_WIDTH + 60, height: height * 2 };
  return {
    width: CARD_WIDTH,
    height: shape === "ellipse" ? Math.round(height * 1.5) : height,
  };
}

/** Lays the boxes out in columns that follow the arrows from left to right. */
export function diagramBoard(
  { nodes, edges }: Diagram,
  newId: () => string,
): string {
  const next = new Map<string, string[]>(nodes.map(({ id }) => [id, []]));
  const hasSource = new Set<string>();
  for (const { from, to } of edges) {
    next.get(from)?.push(to);
    hasSource.add(to);
  }

  // Arrows that lead back would never end, so they don't count for columns.
  const order: string[] = [];
  const state = new Map<string, "open" | "done">();
  const back = new Set<string>();
  const visit = (id: string) => {
    state.set(id, "open");
    for (const to of next.get(id) ?? []) {
      if (state.get(to) === "open") back.add(`${id}\n${to}`);
      else if (!state.has(to)) visit(to);
    }
    state.set(id, "done");
    order.push(id);
  };
  const starts = [
    ...nodes.filter(({ id }) => !hasSource.has(id)),
    ...nodes.filter(({ id }) => hasSource.has(id)),
  ];
  for (const { id } of starts) if (!state.has(id)) visit(id);

  const column = new Map<string, number>(nodes.map(({ id }) => [id, 0]));
  const parent = new Map<string, string>();
  for (const id of order.reverse())
    for (const to of next.get(id) ?? []) {
      const wanted = (column.get(id) ?? 0) + 1;
      if (back.has(`${id}\n${to}`) || wanted <= (column.get(to) ?? 0)) continue;
      column.set(to, wanted);
      parent.set(to, id);
    }

  const children = new Map<string, string[]>();
  for (const { id } of nodes) {
    const of = parent.get(id);
    if (of) children.set(of, [...(children.get(of) ?? []), id]);
  }
  const boxes = new Map(nodes.map((node) => [node.id, node]));
  const place = new Map<
    string,
    { x: number; y: number; width: number; height: number }
  >();
  // Each box has a band of rows for itself and all below it, so none overlap.
  const put = (id: string, y: number): number => {
    const size = sizeOf(boxes.get(id) as DiagramBox);
    let below = 0;
    const inner = children.get(id) ?? [];
    for (const child of inner) below += put(child, y + below) + ROW_GAP;
    const band = Math.max(size.height, below - ROW_GAP);
    if (inner.length && size.height > below - ROW_GAP) {
      const shift = (size.height - (below - ROW_GAP)) / 2;
      const move = (item: string) => {
        const at = place.get(item);
        if (at) at.y += shift;
        for (const child of children.get(item) ?? []) move(child);
      };
      for (const child of inner) move(child);
    }
    place.set(id, {
      ...size,
      x: (column.get(id) ?? 0) * (CARD_WIDTH + 60 + COLUMN_GAP),
      y: y + (band - size.height) / 2,
    });
    return band;
  };
  let bottom = 0;
  for (const { id } of nodes)
    if (!parent.has(id)) bottom += put(id, bottom) + ROW_GAP;

  const ids = new Map(nodes.map(({ id }) => [id, newId()]));
  return `${JSON.stringify(
    {
      nodes: nodes.map(({ id, text, shape }) => {
        const at = place.get(id) as {
          x: number;
          y: number;
          width: number;
          height: number;
        };
        return {
          id: ids.get(id),
          type: "text",
          x: Math.round(at.x),
          y: Math.round(at.y),
          width: at.width,
          height: at.height,
          text,
          ...(shape ? { copperShape: shape } : {}),
        };
      }),
      edges: edges.map(({ from, to, label }) => {
        const forward = (column.get(to) ?? 0) > (column.get(from) ?? 0);
        return {
          id: newId(),
          fromNode: ids.get(from),
          fromSide: forward ? "right" : "bottom",
          toNode: ids.get(to),
          toSide: forward ? "left" : "bottom",
          toEnd: "arrow",
          ...(label ? { label } : {}),
        };
      }),
    },
    null,
    2,
  )}\n`;
}
