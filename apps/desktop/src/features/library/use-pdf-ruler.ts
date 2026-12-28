import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { type PageText, type PdfLine, pageLines } from "./pdf-lines";
import { pageElement } from "./pdf-place";

/** Where the ruler is. A page without text has no lines. */
interface RulerPlace {
  page: number;
  lines: readonly PdfLine[];
  line: number;
}

const percent = (value: number) => `${value * 100}%`;

/** Marks the line on its page and dims what follows, also on later pages. */
function drawRuler(container: HTMLElement | null, place: RulerPlace | null) {
  if (!container) return;
  for (const old of container.querySelectorAll(".copper-pdf-ruler"))
    old.remove();
  const line = place?.lines[place.line];
  for (const page of container.querySelectorAll<HTMLElement>(".page")) {
    const later = place && line && Number(page.dataset.pageNumber) > place.page;
    page.classList.toggle("copper-pdf-later", Boolean(later));
  }
  const page = place && pageElement(container, place.page);
  if (!page || !line) return;
  const layer = document.createElement("div");
  layer.className = "copper-pdf-ruler";
  layer.setAttribute("aria-hidden", "true");
  const add = (name: string, { left, top, width, height }: PdfLine) => {
    const mark = document.createElement("div");
    mark.className = name;
    // Tall letters stand out a little from their line.
    Object.assign(mark.style, {
      left: percent(left - 0.004),
      top: percent(top - height * 0.08),
      width: percent(width + 0.008),
      height: percent(height * 1.16),
    });
    layer.append(mark);
  };
  for (const next of place.lines.slice(place.line + 1))
    add("copper-pdf-ruler-shade", next);
  add("copper-pdf-ruler-line", line);
  page.append(layer);
}

function lineOnScreen(container: HTMLElement, place: RulerPlace) {
  const line = place.lines[place.line];
  const page = pageElement(container, place.page)?.getBoundingClientRect();
  if (!line || !page) return null;
  const view = container.getBoundingClientRect();
  return {
    view,
    top: page.top - view.top + line.top * page.height,
    bottom: page.top - view.top + (line.top + line.height) * page.height,
    left: page.left - view.left + line.left * page.width,
    right: page.left - view.left + (line.left + line.width) * page.width,
  };
}

/** Moves the pages only when the line is near an edge or out of sight. */
function keepInView(container: HTMLElement, place: RulerPlace) {
  const at = lineOnScreen(container, place);
  if (!at?.view.height) return;
  const { view, top, bottom, left, right } = at;
  if (top < view.height * 0.12 || bottom > view.height * 0.72)
    container.scrollTop += top - view.height * 0.35;
  if (left < 0 || (right > view.width && left > view.width * 0.2))
    container.scrollLeft += left - 24;
}

/** A ruler that goes through a PDF line by line. */
export function usePdfRuler({
  pdf,
  viewer,
  container,
}: {
  pdf: PDFDocumentProxy | null;
  viewer: { readonly current: PDFViewer | null };
  container: { readonly current: HTMLElement | null };
}) {
  const [on, setOn] = useState(false);
  /** What to tell: where the ruler is, or why it shows nothing. */
  const [note, setNote] = useState("");
  const [noText, setNoText] = useState(false);
  const place = useRef<RulerPlace | null>(null);
  /** Counts the starts, so that only the last one shows. */
  const begun = useRef(0);
  /** Quick presses wait for each other, so none is lost on a new page. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pages = useMemo(() => {
    const known = new Map<number, Promise<PdfLine[]>>();
    return (number: number) => {
      const found =
        known.get(number) ??
        (async () => {
          if (!pdf) return [];
          const page = await pdf.getPage(number);
          const { width, height, transform } = page.getViewport({ scale: 1 });
          return pageLines((await page.getTextContent()) as PageText, {
            width,
            height,
            transform,
          });
        })().catch(() => []);
      known.set(number, found);
      return found;
    };
  }, [pdf]);

  function show(next: RulerPlace) {
    place.current = next;
    drawRuler(container.current, next);
    setNoText(!next.lines.length);
    setNote(
      next.lines.length
        ? `Line ${next.line + 1} of ${next.lines.length}, page ${next.page}`
        : `Page ${next.page} has no text for the ruler.`,
    );
  }

  /** The first line on screen, or the next one that way when there is none. */
  async function start(by: 1 | -1 = 1): Promise<RulerPlace | null> {
    const page = viewer.current?.currentPageNumber;
    if (!pdf || !page) return null;
    const lines = await pages(page);
    const first = lines.findIndex((_, line) => {
      const box =
        container.current &&
        lineOnScreen(container.current, { page, lines, line });
      return !box || box.top >= -1;
    });
    // Only the empty end of the page shows.
    if (first < 0 && lines.length) {
      if (by > 0 && page < pdf.numPages)
        return { page: page + 1, lines: await pages(page + 1), line: 0 };
      return { page, lines, line: lines.length - 1 };
    }
    return { page, lines, line: Math.max(0, first) };
  }

  /** False after the user scrolled or jumped somewhere else. */
  function inSight(now: RulerPlace) {
    if (!now.lines.length)
      return viewer.current?.currentPageNumber === now.page;
    const box = container.current && lineOnScreen(container.current, now);
    return !box?.view.height || (box.bottom > 0 && box.top < box.view.height);
  }

  async function step(by: 1 | -1) {
    const now = place.current;
    if (!pdf || !now) return;
    let next: RulerPlace | null;
    if (!inSight(now)) next = await start(by);
    else if (now.lines[now.line + by]) next = { ...now, line: now.line + by };
    else {
      const page = now.page + by;
      if (page < 1 || page > pdf.numPages) {
        setNote(by > 0 ? "This is the last line." : "This is the first line.");
        return;
      }
      const lines = await pages(page);
      next = { page, lines, line: by > 0 ? 0 : Math.max(0, lines.length - 1) };
    }
    // The ruler was turned off while the page was read.
    if (!next || !place.current) return;
    // A page without text has no line to scroll to.
    if (!next.lines.length && viewer.current)
      viewer.current.currentPageNumber = next.page;
    if (container.current) keepInView(container.current, next);
    show(next);
  }

  /** Goes to the page on screen, once the viewer has pages. */
  async function begin() {
    if (!on || !viewer.current?.pagesCount) return;
    const now = ++begun.current;
    const first = await start();
    if (first && now === begun.current) show(first);
  }
  const turnedOn = useEffectEvent(() => void begin());
  useEffect(() => {
    if (!on || !pdf) return;
    const box = container.current;
    turnedOn();
    return () => {
      begun.current += 1;
      place.current = null;
      drawRuler(box, null);
      setNote("");
      setNoText(false);
    };
  }, [on, pdf, container]);

  return {
    on,
    note,
    noText,
    turn: setOn,
    move: (by: 1 | -1) => {
      queue.current = queue.current.then(() => step(by));
    },
    /** A PDF that changed on disk gets its pages later, at the same place. */
    pagesReady: () => void begin(),
    /** Pages lose the marks when they are drawn again. */
    redraw: () => {
      if (place.current) drawRuler(container.current, place.current);
    },
  };
}
