import { PDF_COLORS, type PdfColor } from "./pdf-colors";

/**
 * One CSS Custom Highlight for each color, shared by every open PDF reader.
 * Each page of a reader owns a group of ranges; the highlights are rebuilt
 * when a group changes.
 */
export const PDF_HIGHLIGHT_NAME = "copper-pdf-highlight";

export const highlightName = (color: PdfColor) =>
  color === "yellow" ? PDF_HIGHLIGHT_NAME : `${PDF_HIGHLIGHT_NAME}-${color}`;

export interface ColoredRange {
  range: Range;
  color: PdfColor;
}

const groups = new Map<string, ColoredRange[]>();

interface HighlightRegistry {
  set(name: string, highlight: unknown): void;
  delete(name: string): void;
}

function refresh() {
  const registry = (globalThis.CSS as { highlights?: HighlightRegistry })
    ?.highlights;
  const HighlightClass = (
    globalThis as { Highlight?: new (...ranges: Range[]) => unknown }
  ).Highlight;
  if (!registry || !HighlightClass) return;
  const all = [...groups.values()].flat();
  for (const color of PDF_COLORS) {
    const ranges = all
      .filter((item) => item.color === color)
      .map(({ range }) => range);
    if (ranges.length === 0) registry.delete(highlightName(color));
    else registry.set(highlightName(color), new HighlightClass(...ranges));
  }
}

export function setHighlightGroup(key: string, ranges: ColoredRange[]) {
  if (ranges.length > 0) groups.set(key, ranges);
  else if (!groups.delete(key)) return;
  refresh();
}

export function clearHighlightGroups(prefix: string) {
  let changed = false;
  for (const key of [...groups.keys()]) {
    if (key.startsWith(prefix)) changed = groups.delete(key) || changed;
  }
  if (changed) refresh();
}
