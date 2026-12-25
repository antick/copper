export type DrawingKind = "canvas" | "sketch";

const NAMES: Record<DrawingKind, { stem: string; extension: string }> = {
  canvas: { stem: "Untitled board", extension: ".canvas" },
  sketch: { stem: "Untitled sketch", extension: ".excalidraw" },
};

/** An empty JSON Canvas board. */
export const EMPTY_BOARD = `${JSON.stringify({ nodes: [], edges: [] }, null, 2)}\n`;

/** An empty Excalidraw scene, as excalidraw.com writes it. */
export const EMPTY_SKETCH = `${JSON.stringify(
  {
    type: "excalidraw",
    version: 2,
    source: "copper",
    elements: [],
    appState: { gridSize: 20, viewBackgroundColor: "#ffffff" },
    files: {},
  },
  null,
  2,
)}\n`;

export function emptyDrawing(kind: DrawingKind): string {
  return kind === "canvas" ? EMPTY_BOARD : EMPTY_SKETCH;
}

/** First free `Untitled board.canvas`, `Untitled board 2.canvas`, … path. */
export function uniqueDrawingPath(
  kind: DrawingKind,
  folder: string,
  existing: ReadonlySet<string>,
  name?: string,
): string {
  const { extension } = NAMES[kind];
  const stem = name || NAMES[kind].stem;
  const lower = new Set([...existing].map((path) => path.toLowerCase()));
  for (let n = 1; ; n += 1) {
    const file = `${stem}${n === 1 ? "" : ` ${n}`}${extension}`;
    const path = folder ? `${folder}/${file}` : file;
    if (!lower.has(path.toLowerCase())) return path;
  }
}
