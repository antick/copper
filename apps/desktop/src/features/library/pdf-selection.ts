import type { PageArea } from "./pdf-area";
import { normalizeQuote, occurrenceAt } from "./pdf-highlights";
import { indexTextLayer } from "./text-layer-index";

/** Text or a box on a page that can become a highlight. */
export interface PendingHighlight {
  page: number;
  quote: string;
  occurrence: number;
  top: number;
  left: number;
  /** A box on the page instead of text. */
  area?: PageArea;
  error?: string;
}

const POPOVER_WIDTH = 300;

/** A place for the popover below a box on screen, inside the reader. */
export function popoverPlace(
  frame: HTMLElement | null,
  rect: { left: number; bottom: number },
) {
  const box = frame?.getBoundingClientRect();
  if (!box) return { top: 8, left: 8 };
  return {
    top: Math.max(8, Math.min(rect.bottom - box.top + 6, box.height - 90)),
    left: Math.min(
      Math.max(rect.left - box.left, 8),
      Math.max(box.width - POPOVER_WIDTH - 8, 8),
    ),
  };
}

/** The selected text in a view, or null when there is none. */
export function readSelection(
  container: HTMLElement,
  frame: HTMLElement,
): PendingHighlight | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0)
    return null;
  const range = selection.getRangeAt(0);
  const pageOf = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(
      ".page",
    );
  const startPage = pageOf(range.startContainer);
  const endPage = pageOf(range.endContainer);
  const quote = normalizeQuote(selection.toString());
  if (!startPage || !container.contains(startPage) || !quote) return null;
  const position = popoverPlace(frame, range.getBoundingClientRect());
  const page = Number(startPage.dataset.pageNumber);
  if (startPage !== endPage)
    return {
      page,
      quote,
      occurrence: 1,
      ...position,
      error: "Select text on one page to highlight it.",
    };
  const layer = startPage.querySelector(".textLayer");
  let occurrence = 1;
  if (layer) {
    const index = indexTextLayer(layer);
    const offset = index.offsetOf(range.startContainer, range.startOffset);
    if (offset !== null) occurrence = occurrenceAt(index.text, quote, offset);
  }
  return { page, quote, occurrence, ...position };
}
