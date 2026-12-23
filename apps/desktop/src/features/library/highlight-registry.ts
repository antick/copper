/**
 * One CSS Custom Highlight shared by every open PDF reader. Each reader page
 * owns a group of ranges; the highlight is rebuilt when a group changes.
 */
export const PDF_HIGHLIGHT_NAME = "copper-pdf-highlight";

const groups = new Map<string, Range[]>();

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
  const ranges = [...groups.values()].flat();
  if (ranges.length === 0) registry.delete(PDF_HIGHLIGHT_NAME);
  else registry.set(PDF_HIGHLIGHT_NAME, new HighlightClass(...ranges));
}

export function setHighlightGroup(key: string, ranges: Range[]) {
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

export function highlightGroup(key: string): readonly Range[] {
  return groups.get(key) ?? [];
}
