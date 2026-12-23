/**
 * JSON Canvas 1.0 (https://jsoncanvas.org) with Copper extensions that other
 * apps ignore: `copperShape` on text nodes and top-level `copperStrokes`.
 * Unknown fields are kept everywhere so files from other apps round-trip.
 */

export type Side = "top" | "right" | "bottom" | "left";
export type EdgeEnd = "none" | "arrow";
export type CopperShape = "sticky" | "rectangle" | "ellipse" | "diamond";

interface NodeBase {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  [field: string]: unknown;
}

export interface TextNode extends NodeBase {
  type: "text";
  text: string;
  copperShape?: CopperShape;
}

export interface FileNode extends NodeBase {
  type: "file";
  file: string;
  subpath?: string;
}

export interface LinkNode extends NodeBase {
  type: "link";
  url: string;
}

export interface GroupNode extends NodeBase {
  type: "group";
  label?: string;
}

export type CanvasNode = TextNode | FileNode | LinkNode | GroupNode | NodeBase;

export interface CanvasEdge {
  id: string;
  fromNode: string;
  toNode: string;
  fromSide?: Side;
  toSide?: Side;
  fromEnd?: EdgeEnd;
  toEnd?: EdgeEnd;
  color?: string;
  label?: string;
  [field: string]: unknown;
}

export interface Stroke {
  id: string;
  color?: string;
  size: number;
  /** Points in board coordinates as `[x, y, pressure]`. */
  points: [number, number, number][];
}

export interface CanvasDocument {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  copperStrokes?: Stroke[];
  [field: string]: unknown;
}

export class CanvasParseError extends Error {
  override name = "CanvasParseError";
}

const SIDES = new Set(["top", "right", "bottom", "left"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Parses a board file, or throws CanvasParseError with a reason. */
export function parseCanvas(text: string): CanvasDocument {
  let raw: unknown;
  try {
    raw = text.trim() ? JSON.parse(text) : { nodes: [], edges: [] };
  } catch (cause) {
    throw new CanvasParseError(
      `The board is not valid JSON: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }
  if (!isRecord(raw))
    throw new CanvasParseError("The board must be a JSON object.");
  const nodes = raw.nodes ?? [];
  const edges = raw.edges ?? [];
  if (!Array.isArray(nodes) || !Array.isArray(edges)) {
    throw new CanvasParseError("The board's nodes and edges must be lists.");
  }
  const ids = new Set<string>();
  nodes.forEach((node, index) => {
    if (
      !isRecord(node) ||
      typeof node.id !== "string" ||
      typeof node.type !== "string" ||
      !["x", "y", "width", "height"].every((key) => isFiniteNumber(node[key]))
    ) {
      throw new CanvasParseError(
        `Card ${index + 1} needs an id, a type, a position and a size.`,
      );
    }
    ids.add(node.id);
  });
  edges.forEach((edge, index) => {
    if (
      !isRecord(edge) ||
      typeof edge.id !== "string" ||
      typeof edge.fromNode !== "string" ||
      typeof edge.toNode !== "string"
    ) {
      throw new CanvasParseError(
        `Arrow ${index + 1} needs an id and the two cards it connects.`,
      );
    }
  });
  const strokes = Array.isArray(raw.copperStrokes)
    ? raw.copperStrokes.filter(
        (stroke): stroke is Stroke =>
          isRecord(stroke) &&
          typeof stroke.id === "string" &&
          Array.isArray(stroke.points),
      )
    : undefined;
  return {
    ...raw,
    nodes: nodes as CanvasNode[],
    // Arrows to missing cards cannot be drawn; drop them.
    edges: (edges as CanvasEdge[]).filter(
      (edge) => ids.has(edge.fromNode) && ids.has(edge.toNode),
    ),
    ...(strokes ? { copperStrokes: strokes } : {}),
  };
}

export function serializeCanvas(document: CanvasDocument): string {
  const { copperStrokes, ...rest } = document;
  const output =
    copperStrokes && copperStrokes.length > 0
      ? { ...rest, copperStrokes }
      : rest;
  return `${JSON.stringify(output, null, 2)}\n`;
}

export function isSide(value: unknown): value is Side {
  return typeof value === "string" && SIDES.has(value);
}

/** A random 16-character id, the length other JSON Canvas apps use. */
export function newId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Points file cards at a renamed file or folder. Returns null when nothing
 * on the board refers to it.
 */
export function renameInCanvas(
  document: CanvasDocument,
  from: string,
  to: string,
): CanvasDocument | null {
  let changed = false;
  const nodes = document.nodes.map((node) => {
    if (node.type !== "file" || typeof node.file !== "string") return node;
    const file = node.file;
    const next =
      file === from
        ? to
        : file.startsWith(`${from}/`)
          ? `${to}${file.slice(from.length)}`
          : null;
    if (next === null) return node;
    changed = true;
    return { ...node, file: next };
  });
  return changed ? { ...document, nodes } : null;
}

/** JSON Canvas preset colors 1 to 6. */
export const PRESET_COLORS: Record<string, string> = {
  "1": "#e5484d",
  "2": "#f76b15",
  "3": "#ffc53d",
  "4": "#30a46c",
  "5": "#00a2c7",
  "6": "#8e4ec6",
};

export function colorValue(color: string | undefined): string | undefined {
  if (!color) return undefined;
  return (
    PRESET_COLORS[color] ??
    (/^#[0-9a-f]{3,8}$/i.test(color) ? color : undefined)
  );
}
