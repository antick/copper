import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { useMemo, useRef, useState } from "react";
import {
  EMPTY_HISTORY,
  leavePlace,
  type PdfHistory,
  stepHistory,
} from "./pdf-history";
import { currentPlace, type PdfPlace, showPlace } from "./pdf-place";

/** Remembers the places that jumps start from. Scrolling is not a jump. */
export function usePdfHistory(
  viewer: { readonly current: PDFViewer | null },
  container: { readonly current: HTMLElement | null },
) {
  const [history, setHistory] = useState(EMPTY_HISTORY);
  const latest = useRef<PdfHistory>(EMPTY_HISTORY);
  /** Where a search began. All its matches together are one jump. */
  const search = useRef<{ from: PdfPlace; left: boolean } | null>(null);

  const actions = useMemo(() => {
    const now = () =>
      viewer.current?.pagesCount && container.current
        ? currentPlace(viewer.current, container.current)
        : null;
    const store = (next: PdfHistory) => {
      latest.current = next;
      setHistory(next);
    };
    const leave = (from = now()) => {
      search.current = null;
      if (from) store(leavePlace(latest.current, from));
    };
    return {
      /** Call this just before a jump. */
      leave: () => leave(),
      searching: (query: string) => {
        const from = now();
        if (!query) search.current = null;
        else if (from && !search.current?.left)
          search.current = { from, left: false };
      },
      /** The search is about to show a match. */
      found: () => {
        const started = search.current;
        if (!started || started.left) return;
        leave(started.from);
        search.current = { ...started, left: true };
      },
      step: (direction: "back" | "forward") => {
        const from = now();
        if (!from || !viewer.current || !container.current) return;
        const step = stepHistory(latest.current, direction, from);
        store(step.history);
        if (!step.place) return;
        search.current = null;
        showPlace(viewer.current, container.current, step.place);
      },
      clear: () => {
        search.current = null;
        store(EMPTY_HISTORY);
      },
    };
  }, [viewer, container]);
  return { history, ...actions };
}

/** What the PDF's own links call: pdf.js expects this shape. */
export const linkHistory = (history: {
  leave: () => void;
  step: (direction: "back" | "forward") => void;
}) => ({
  pushCurrentPosition: history.leave,
  push: () => undefined,
  pushPage: () => undefined,
  back: () => history.step("back"),
  forward: () => history.step("forward"),
});
