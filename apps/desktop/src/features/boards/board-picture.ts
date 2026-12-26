import type { Box } from "@/features/boards/board-guides";
import type { Stroke } from "@/features/boards/json-canvas";
import { withPictureData } from "@/lib/picture-data";

const MARGIN = 40;
/** Larger pictures can't be drawn or are refused by other apps. */
const MAX_SIDE = 8_000;
const HIDDEN = [
  "react-flow__handle",
  "react-flow__resize-control",
  "react-flow__nodesselection",
  "copper-board-guides",
];

/** Everything on a board, pen strokes included. Null when it is empty. */
export function pictureArea(
  cards: readonly Box[],
  strokes: readonly Stroke[],
): Box | null {
  const boxes = [
    ...cards,
    ...strokes.flatMap(({ points, size }) =>
      points.map(([x, y]) => ({
        x: x - size,
        y: y - size,
        width: size * 2,
        height: size * 2,
      })),
    ),
  ];
  if (!boxes.length) return null;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const box of boxes) {
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  return {
    x: left - MARGIN,
    y: top - MARGIN,
    width: right - left + MARGIN * 2,
    height: bottom - top + MARGIN * 2,
  };
}

/**
 * Writes theme colors out in drawn lines, because a picture has no theme.
 * Returns how to put the old ones back.
 */
function plainColors(root: Element): () => void {
  const lines = [
    ...root.querySelectorAll<SVGElement>("svg :is(path, line, polyline)"),
  ].map((line) => ({ line, before: line.getAttribute("style") }));
  // Read them all first, so that nothing is laid out again in between.
  const colors = lines.map(({ line }) => {
    const { stroke, fill } = getComputedStyle(line);
    return { stroke, fill };
  });
  lines.forEach(({ line }, index) => {
    line.style.stroke = colors[index].stroke;
    line.style.fill = colors[index].fill;
  });
  return () => {
    for (const { line, before } of lines)
      if (before === null) line.removeAttribute("style");
      else line.setAttribute("style", before);
  };
}

/** Draws the whole board, also the part that is off screen. */
export async function boardPicture(
  frame: HTMLElement,
  area: Box,
  format: "png" | "svg",
): Promise<Blob> {
  const viewport = frame.querySelector<HTMLElement>(".react-flow__viewport");
  if (!viewport) throw new Error("The board is not ready yet.");
  const { toBlob, toSvg } = await import("html-to-image");
  const { missing, restore: restorePictures } = withPictureData(viewport);
  const largest = Math.max(area.width, area.height);
  const scale = format === "png" ? Math.min(2, MAX_SIDE / largest) : 1;
  const options = {
    width: Math.ceil(area.width),
    height: Math.ceil(area.height),
    pixelRatio: scale,
    skipFonts: true,
    backgroundColor: getComputedStyle(frame)
      .getPropertyValue("--editor-bg")
      .trim(),
    style: {
      width: `${Math.ceil(area.width)}px`,
      height: `${Math.ceil(area.height)}px`,
      transform: `translate(${-area.x}px, ${-area.y}px) scale(1)`,
    },
    filter: (node: Node) =>
      !missing.has(node) &&
      !(
        node instanceof Element &&
        HIDDEN.some((name) => node.classList.contains(name))
      ),
  };
  const restore = plainColors(viewport);
  try {
    if (format === "png") {
      const blob = await toBlob(viewport, options);
      if (!blob) throw new Error("The picture could not be drawn.");
      return blob;
    }
    const url = await toSvg(viewport, options);
    const [, text = ""] = url.split(/,(.*)/s);
    return new Blob([decodeURIComponent(text)], { type: "image/svg+xml" });
  } finally {
    restore();
    restorePictures();
  }
}

export function downloadPicture(name: string, blob: Blob) {
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}
