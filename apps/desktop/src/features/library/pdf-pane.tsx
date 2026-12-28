import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Maximize,
  Minus,
  MoveHorizontal,
  Plus,
  Ruler,
  SquareDashedMousePointer,
  X,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  EventBus,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
} from "pdfjs-dist/web/pdf_viewer.mjs";
import {
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { commandFromKeyboard } from "@/app/commands/registry";
import { IconButton } from "@/components/ui/icon-button";
import { guessPlatform } from "@/lib/copper/platform";
import { isMacPlatform } from "@/lib/platform";
import { clearHighlightGroups, setHighlightGroup } from "./highlight-registry";
import { areaStyle } from "./pdf-area";
import { AreaTool } from "./pdf-area-tool";
import type { PdfColor } from "./pdf-colors";
import { aroundPhotos, pagePhotos } from "./pdf-dark";
import type { PdfTarget } from "./pdf-destination";
import { HighlightPopover } from "./pdf-highlight-popover";
import { findQuote, type PdfHighlight } from "./pdf-highlights";
import { savedPage, savePage } from "./pdf-last-page";
import { PdfLinkPreview, usePdfLinkPreview } from "./pdf-link-preview";
import {
  PDF_PAGE_EVENT,
  type PdfPageRequest,
  takePdfPage,
  takePdfWords,
} from "./pdf-page-requests";
import {
  currentPlace,
  type PdfPlace,
  pageElement,
  showPlace,
} from "./pdf-place";
import {
  type PendingHighlight,
  popoverPlace,
  readSelection,
} from "./pdf-selection";
import { indexTextLayer } from "./text-layer-index";
import { linkHistory, usePdfHistory } from "./use-pdf-history";
import { usePdfRuler } from "./use-pdf-ruler";

const MIN_SCALE = 0.25;
const MAX_SCALE = 5;
const ALT = isMacPlatform(guessPlatform()) ? "⌥" : "Alt+";
let paneCount = 0;

/** What the reader can ask of a pane. */
export interface PdfPaneHandle {
  goToPage: (page: number) => void;
  goToTarget: (target: PdfTarget) => void;
  place: () => PdfPlace | null;
  focus: () => void;
}

const inList = (target: EventTarget) =>
  target instanceof Element && Boolean(target.closest(".copper-pdf-list"));

/** Marks saved boxes on a page. */
function drawAreas(
  page: Element | null,
  highlights: readonly PdfHighlight[],
  pageNumber: number,
) {
  if (!page) return;
  for (const old of page.querySelectorAll(":scope > .copper-pdf-area"))
    old.remove();
  for (const { area, page: own, color } of highlights) {
    if (!area || own !== pageNumber) continue;
    const mark = globalThis.document.createElement("div");
    mark.className = "copper-pdf-area";
    mark.dataset.color = color ?? "yellow";
    Object.assign(mark.style, areaStyle(area));
    page.append(mark);
  }
}

/** What pdf.js needs to look for a phrase, or for each of some words. */
const findRequest = (
  query: string | string[],
  type: "" | "again",
  findPrevious = false,
) => ({
  source: null,
  type,
  query,
  caseSensitive: false,
  entireWord: false,
  highlightAll: true,
  findPrevious,
  matchDiacritics: false,
});

/**
 * One view of a PDF with its own page, zoom, search and history. The reader
 * shows one or two of them for the same document.
 */
export function PdfPane({
  ref,
  vaultId,
  path,
  document,
  highlights,
  color,
  saving,
  dark,
  title,
  main,
  kept,
  start,
  body,
  trailing,
  onColor,
  onSave,
  onExplain,
  onBeside,
  onPage,
  onActive,
  onClose,
}: {
  ref?: Ref<PdfPaneHandle>;
  vaultId: string;
  path: string;
  document: PDFDocumentProxy | null;
  highlights: PdfHighlight[];
  color: PdfColor;
  saving: boolean;
  dark: boolean;
  /** Name of the pane, when there are two. */
  title?: string;
  /** The main pane opens where the user stopped and follows links in notes. */
  main: boolean;
  /** Where to go back to after the file changed on disk. */
  kept: RefObject<PdfPlace | null>;
  /** Where the pane opens the first time. */
  start?: PdfTarget | PdfPlace;
  /** A list beside the pages. */
  body?: ReactNode;
  trailing?: ReactNode;
  onColor: (color: PdfColor) => void;
  /** True once the highlight is in the note. */
  onSave: (highlight: PendingHighlight, comment?: string) => Promise<boolean>;
  onExplain?: (quote: string, page: number) => void;
  onBeside: (target: PdfTarget) => void;
  onPage: (page: number) => void;
  /** The user works in this pane, or in the list beside its pages. */
  onActive: (inList: boolean) => void;
  onClose?: () => void;
}) {
  const frameRef = useRef<HTMLElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const pdfViewer = useRef<PDFViewer | null>(null);
  const eventBus = useRef<EventBus | null>(null);
  const links = useRef<PDFLinkService | null>(null);
  const highlightsRef = useRef<PdfHighlight[]>([]);
  const readerId = useMemo(() => {
    paneCount += 1;
    return `reader-${paneCount}:`;
  }, []);
  const findId = useId();
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [scale, setScale] = useState(1);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState({ current: 0, total: 0 });
  /** Words from Vault search. Find looks for each until the text changes. */
  const asked = useRef<{ text: string; words: string[] } | null>(null);
  const [pending, setPending] = useState<PendingHighlight | null>(null);
  const [composing, setComposing] = useState(false);
  /** Draws boxes instead of selecting text. */
  const [boxing, setBoxing] = useState(false);
  const history = usePdfHistory(pdfViewer, containerRef);
  const ruler = usePdfRuler({
    pdf: document,
    viewer: pdfViewer,
    container: containerRef,
  });
  const linkPreview = usePdfLinkPreview(containerRef, frameRef);
  const back = history.history.back.at(-1);
  const forward = history.history.forward.at(-1);

  const drawPage = useCallback(
    (pageNumber: number) => {
      const element = pageElement(containerRef.current, pageNumber);
      const layer = element?.querySelector(".textLayer");
      const key = `${readerId}${pageNumber}`;
      drawAreas(element, highlightsRef.current, pageNumber);
      if (!layer) return setHighlightGroup(key, []);
      const index = indexTextLayer(layer);
      const ranges = highlightsRef.current.flatMap((highlight) => {
        if (highlight.page !== pageNumber || highlight.area) return [];
        const match = findQuote(
          index.text,
          highlight.quote,
          highlight.occurrence,
        );
        const range = match && index.range(match.start, match.end);
        return range ? [{ range, color: highlight.color ?? "yellow" }] : [];
      });
      setHighlightGroup(key, ranges);
    },
    [readerId],
  );

  /** Dark pages leave photos as they are. */
  const markPhotos = useEffectEvent((pageNumber: number) => {
    if (!dark || !document) return;
    void pagePhotos(document, pageNumber).then((photos) =>
      pageElement(containerRef.current, pageNumber)?.style.setProperty(
        "--copper-pdf-photos",
        aroundPhotos(photos),
      ),
    );
  });
  const redraw = useEffectEvent((pageNumber: number) => {
    drawPage(pageNumber);
    ruler.redraw();
  });
  const onPageChange = useEffectEvent((pageNumber: number) => {
    setPage(pageNumber);
    setPageInput(String(pageNumber));
    if (main) savePage(vaultId, path, pageNumber);
    onPage(pageNumber);
  });
  const onPagesReady = useEffectEvent(() => {
    const viewer = pdfViewer.current;
    const container = containerRef.current;
    if (!viewer || !container) return;
    const before = kept.current;
    kept.current = null;
    viewer.currentScaleValue = before?.scale ?? "page-width";
    const wanted = main ? takePdfPage(vaultId, path) : null;
    if (wanted) {
      if (wanted <= viewer.pagesCount) viewer.currentPageNumber = wanted;
      markWords();
    } else if (before) showPlace(viewer, container, before);
    else if (typeof start === "string" || Array.isArray(start))
      // The place where a view opens is not a jump to go back from.
      void links.current
        ?.goToDestination(start)
        .then(history.clear, () => undefined);
    else if (start) showPlace(viewer, container, start);
    else {
      const last = main ? savedPage(vaultId, path) : null;
      if (last && last <= viewer.pagesCount) viewer.currentPageNumber = last;
    }
    ruler.pagesReady();
  });
  /** Marks the words of a search, from the page on screen. */
  const markWords = useEffectEvent(() => {
    const words = takePdfWords(vaultId, path);
    if (!words) return;
    const text = words.join(" ");
    asked.current = { text, words };
    setQuery(text);
    eventBus.current?.dispatch("find", findRequest(words, ""));
  });
  const latestHistory = useRef(history);
  latestHistory.current = history;
  const latestRuler = useRef(ruler);
  latestRuler.current = ruler;

  // The viewer lives as long as the pane.
  useEffect(() => {
    const container = containerRef.current;
    const viewerElement = viewerRef.current;
    if (!container || !viewerElement) return;
    const listeners = new AbortController();
    const bus = new EventBus();
    const linkService = new PDFLinkService({ eventBus: bus });
    const findController = new PDFFindController({
      eventBus: bus,
      linkService,
    });
    const viewer = new PDFViewer({
      container,
      viewer: viewerElement,
      eventBus: bus,
      linkService,
      findController,
      textLayerMode: 1,
      // Ends its scroll and resize listeners. The types leave this option out.
      ...{ abortSignal: listeners.signal },
    });
    linkService.setViewer(viewer);
    linkService.setHistory?.(
      linkHistory({
        leave: () => latestHistory.current.leave(),
        step: (direction) => latestHistory.current.step(direction),
      }),
    );
    links.current = linkService;
    pdfViewer.current = viewer;
    eventBus.current = bus;

    bus.on("pagesinit", () => onPagesReady());
    bus.on("pagechanging", (event: { pageNumber: number }) =>
      onPageChange(event.pageNumber),
    );
    bus.on("scalechanging", (event: { scale: number }) => {
      setScale(event.scale);
      latestRuler.current.redraw();
    });
    bus.on("textlayerrendered", (event: { pageNumber: number }) =>
      redraw(event.pageNumber),
    );
    // A new zoom draws the page again without the boxes on it.
    bus.on("pagerendered", (event: { pageNumber: number }) => {
      redraw(event.pageNumber);
      markPhotos(event.pageNumber);
    });
    // Opening a panel or resizing the window keeps the page as wide or as
    // high as the reader, until the user picks another zoom.
    const resized = new ResizeObserver(() => {
      const fit = viewer.currentScaleValue;
      if (viewer.pagesCount && (fit === "page-width" || fit === "page-fit"))
        viewer.currentScaleValue = fit;
    });
    resized.observe(container);
    const onMatches = (event: {
      matchesCount?: { current: number; total: number };
      state?: number;
    }) => {
      if (event.matchesCount) setMatches(event.matchesCount);
      // Found, or found again from the other end of the file.
      if (event.state === 0 || event.state === 2) latestHistory.current.found();
    };
    bus.on("updatefindmatchescount", onMatches);
    bus.on("updatefindcontrolstate", onMatches);
    return () => {
      resized.disconnect();
      clearHighlightGroups(readerId);
      // The reader shows an error in place of its panes until the file is back.
      if (viewer.pagesCount) kept.current = currentPlace(viewer, container);
      pdfViewer.current = null;
      links.current = null;
      eventBus.current = null;
      viewer.setDocument(null as unknown as PDFDocumentProxy);
      linkService.setDocument(null);
      listeners.abort();
    };
  }, [readerId, kept]);

  useEffect(() => {
    const viewer = pdfViewer.current;
    const linkService = links.current;
    if (!viewer || !linkService || !document) return;
    linkService.setDocument(document, null);
    viewer.setDocument(document);
    return () => {
      // The pane itself went away.
      if (pdfViewer.current !== viewer) return;
      if (viewer.pagesCount && containerRef.current)
        kept.current = currentPlace(viewer, containerRef.current);
      setQuery("");
      viewer.setDocument(null as unknown as PDFDocumentProxy);
      linkService.setDocument(null);
    };
  }, [document, kept]);

  // Redraw rendered pages when the note's highlights change.
  useEffect(() => {
    highlightsRef.current = highlights;
    const pages = containerRef.current?.querySelectorAll(".page") ?? [];
    for (const element of pages) {
      const number = Number((element as HTMLElement).dataset.pageNumber);
      if (number) drawPage(number);
    }
  }, [drawPage, highlights]);

  useEffect(() => {
    if (!dark || !document) return;
    for (const canvas of containerRef.current?.querySelectorAll(
      ".page canvas",
    ) ?? []) {
      const element = canvas.closest<HTMLElement>(".page");
      markPhotos(Number(element?.dataset.pageNumber));
    }
  }, [dark, document]);

  const onEscape = useEffectEvent(() => stopBoxing());
  useEffect(() => {
    if (!boxing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onEscape();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [boxing]);

  // Links like `paper.pdf#page=3` while the reader is already open.
  useEffect(() => {
    if (!main) return;
    function onRequest(event: Event) {
      const detail = (event as CustomEvent<PdfPageRequest>).detail;
      if (detail.vaultId !== vaultId || detail.path !== path) return;
      const viewer = pdfViewer.current;
      // Still loading: `pagesinit` takes the request when there are pages.
      if (!viewer?.pagesCount) return;
      const page = takePdfPage(vaultId, path);
      if (page && page <= viewer.pagesCount) {
        latestHistory.current.leave();
        viewer.currentPageNumber = page;
      }
      markWords();
    }
    window.addEventListener(PDF_PAGE_EVENT, onRequest);
    return () => window.removeEventListener(PDF_PAGE_EVENT, onRequest);
  }, [main, path, vaultId]);

  function goTo(pageNumber: number) {
    const viewer = pdfViewer.current;
    if (!viewer || !document || !Number.isFinite(pageNumber)) return;
    history.leave();
    viewer.currentPageNumber = Math.min(
      Math.max(1, Math.round(pageNumber)),
      document.numPages,
    );
  }

  function goToTarget(target: PdfTarget) {
    // The link service tells the history itself.
    void links.current?.goToDestination?.(target);
  }

  useImperativeHandle(ref, () => ({
    goToPage: goTo,
    goToTarget,
    place: () =>
      pdfViewer.current?.pagesCount && containerRef.current
        ? currentPlace(pdfViewer.current, containerRef.current)
        : null,
    focus: () => containerRef.current?.focus({ preventScroll: true }),
  }));

  function zoom(factor: number) {
    const viewer = pdfViewer.current;
    if (!viewer) return;
    viewer.currentScale = Math.min(
      MAX_SCALE,
      Math.max(MIN_SCALE, viewer.currentScale * factor),
    );
  }

  function find(text: string, findPrevious = false, again = true) {
    history.searching(text);
    const words = asked.current?.text === text ? asked.current.words : text;
    eventBus.current?.dispatch(
      "find",
      findRequest(words, again ? "again" : "", findPrevious),
    );
  }

  function cancelPending() {
    setComposing(false);
    setPending(null);
  }

  function onSelectionEnd() {
    window.setTimeout(() => {
      const container = containerRef.current;
      const frame = frameRef.current;
      if (!container || !frame) return;
      const selected = readSelection(container, frame);
      if (selected || !composing) setPending(selected);
    }, 0);
  }

  function stopBoxing() {
    setBoxing(false);
    if (pending?.area) cancelPending();
  }

  async function save(comment?: string) {
    if (!pending || pending.error || saving) return;
    if (!(await onSave(pending, comment))) return;
    window.getSelection()?.removeAllRanges();
    cancelPending();
    setBoxing(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    // Menus open outside the pane, and lists beside the pages use arrows too.
    if (
      event.defaultPrevented ||
      !event.currentTarget.contains(target) ||
      target.closest(".copper-pdf-list, .copper-pdf-popover")
    )
      return;
    const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
    const typing = target.matches("input, textarea");
    if (altKey && !ctrlKey && !metaKey && !shiftKey) {
      // Option with an arrow moves by words in a text field on macOS.
      if (typing && isMacPlatform(guessPlatform())) return;
      if (key !== "ArrowLeft" && key !== "ArrowRight") return;
      // The user can give these keys to a command.
      if (commandFromKeyboard(event.nativeEvent)) return;
      event.preventDefault();
      history.step(key === "ArrowLeft" ? "back" : "forward");
      return;
    }
    if (!ruler.on || typing || altKey || ctrlKey || metaKey || shiftKey) return;
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      ruler.move(key === "ArrowDown" ? 1 : -1);
    } else if (key === "Escape" && !boxing && !pending) {
      event.preventDefault();
      ruler.turn(false);
    }
  }

  /** Menus are drawn elsewhere, so they do not say which place is in use. */
  const used = ({ target, currentTarget }: React.SyntheticEvent) => {
    if (target instanceof Node && currentTarget.contains(target))
      onActive(inList(target));
  };

  return (
    <section
      ref={frameRef}
      className="copper-pdf-pane"
      aria-label={title ?? "PDF"}
      data-main={main || undefined}
      onKeyDown={onKeyDown}
      onFocusCapture={used}
      onPointerDownCapture={used}
    >
      <div
        className="copper-pdf-toolbar"
        role="toolbar"
        aria-label={title ? `PDF reader, ${title}` : "PDF reader"}
      >
        {title ? <strong className="copper-pdf-title">{title}</strong> : null}
        <form
          className="copper-pdf-page"
          onSubmit={(event) => {
            event.preventDefault();
            const wanted = Number(pageInput);
            if (pageInput.trim() && Number.isFinite(wanted)) goTo(wanted);
            else setPageInput(String(page));
          }}
        >
          <input
            aria-label="Page"
            inputMode="numeric"
            value={pageInput}
            disabled={!document}
            onChange={(event) => setPageInput(event.target.value)}
            onBlur={() => setPageInput(String(page))}
          />
          <span>of {document?.numPages || "–"}</span>
        </form>
        <div className="copper-pdf-group">
          <button
            type="button"
            className="copper-text-button copper-pdf-back"
            aria-label={back ? `Back to page ${back.page}` : "Back in this PDF"}
            title={`Back (${ALT}←)`}
            disabled={!back}
            onClick={() => history.step("back")}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            {back ? (
              <span className="copper-pdf-label">Back to p. {back.page}</span>
            ) : null}
          </button>
          <IconButton
            label={
              forward
                ? `Forward to page ${forward.page}`
                : "Forward in this PDF"
            }
            title={`Forward (${ALT}→)`}
            disabled={!forward}
            onClick={() => history.step("forward")}
          >
            <ArrowRight size={15} />
          </IconButton>
        </div>
        <div className="copper-pdf-group">
          <IconButton
            label="Zoom out"
            disabled={!document}
            onClick={() => zoom(1 / 1.15)}
          >
            <Minus size={15} />
          </IconButton>
          <span className="copper-pdf-scale" aria-live="polite">
            {Math.round(scale * 100)}%
          </span>
          <IconButton
            label="Zoom in"
            disabled={!document}
            onClick={() => zoom(1.15)}
          >
            <Plus size={15} />
          </IconButton>
          <IconButton
            label="Fit width"
            disabled={!document}
            onClick={() => {
              if (pdfViewer.current)
                pdfViewer.current.currentScaleValue = "page-width";
            }}
          >
            <MoveHorizontal size={15} />
          </IconButton>
          <IconButton
            label="Fit page"
            disabled={!document}
            onClick={() => {
              if (pdfViewer.current)
                pdfViewer.current.currentScaleValue = "page-fit";
            }}
          >
            <Maximize size={14} />
          </IconButton>
          <IconButton
            label="Highlight an area"
            aria-pressed={boxing}
            className={boxing ? "copper-pdf-tool-active" : undefined}
            disabled={!document}
            onClick={() => (boxing ? stopBoxing() : setBoxing(true))}
          >
            <SquareDashedMousePointer size={15} />
          </IconButton>
        </div>
        <div className="copper-pdf-group">
          <IconButton
            label="Reading ruler"
            title="Reading ruler"
            aria-pressed={ruler.on}
            className={ruler.on ? "copper-pdf-tool-active" : undefined}
            disabled={!document}
            onClick={() => ruler.turn(!ruler.on)}
          >
            <Ruler size={15} />
          </IconButton>
          {ruler.on ? (
            <>
              <IconButton
                label="Line up"
                title="Line up (↑)"
                onClick={() => ruler.move(-1)}
              >
                <ArrowUp size={15} />
              </IconButton>
              <IconButton
                label="Line down"
                title="Line down (↓)"
                onClick={() => ruler.move(1)}
              >
                <ArrowDown size={15} />
              </IconButton>
            </>
          ) : null}
        </div>
        <form
          className="copper-pdf-find"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            find(query);
          }}
        >
          <label htmlFor={findId} className="sr-only">
            Find in PDF
          </label>
          <input
            id={findId}
            type="search"
            placeholder="Find"
            value={query}
            disabled={!document}
            onChange={(event) => {
              setQuery(event.target.value);
              asked.current = null;
              find(event.target.value, false, false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.shiftKey) {
                event.preventDefault();
                find(query, true);
              }
            }}
          />
          {query ? (
            <span className="copper-pdf-matches" aria-live="polite">
              {matches.total
                ? `${matches.current} of ${matches.total}`
                : "No matches"}
            </span>
          ) : null}
          <IconButton
            label="Previous match"
            disabled={!query}
            onClick={() => find(query, true)}
          >
            <ChevronUp size={15} />
          </IconButton>
          <IconButton
            label="Next match"
            disabled={!query}
            onClick={() => find(query)}
          >
            <ChevronDown size={15} />
          </IconButton>
        </form>
        {trailing || onClose ? (
          <div className="copper-pdf-group copper-pdf-trailing">
            {trailing}
            {onClose ? (
              <IconButton label="Close second place" onClick={onClose}>
                <X size={15} />
              </IconButton>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="copper-pdf-body">
        <div
          className="copper-pdf-scroll"
          ref={containerRef}
          // Arrow keys reach the pages and the ruler from here.
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll area needs the keyboard
          tabIndex={0}
          role="region"
          aria-label={title ? `Pages, ${title}` : "Pages"}
          onMouseUp={onSelectionEnd}
          onKeyUp={(event) => {
            if (event.shiftKey) onSelectionEnd();
          }}
          {...linkPreview.handlers}
        >
          <div className="pdfViewer" ref={viewerRef} />
        </div>
        {boxing ? (
          <AreaTool
            frame={frameRef}
            container={containerRef}
            onStart={cancelPending}
            onArea={(pageNumber, area, corner) =>
              setPending({
                page: pageNumber,
                quote: "",
                occurrence: 1,
                area,
                ...popoverPlace(frameRef.current, corner),
              })
            }
          />
        ) : null}
        {ruler.on && ruler.noText && !boxing ? (
          <p className="copper-pdf-hint" aria-hidden="true">
            {ruler.note}
          </p>
        ) : null}
        {body}
      </div>
      {pending ? (
        <HighlightPopover
          pending={pending}
          color={color}
          saving={saving}
          composing={composing}
          onColor={onColor}
          onCompose={() => setComposing(true)}
          onSave={(comment) => void save(comment)}
          onCancel={cancelPending}
          onExplain={
            onExplain &&
            (() => {
              onExplain(pending.quote, pending.page);
              setPending(null);
            })
          }
        />
      ) : null}
      {document && linkPreview.preview && !boxing ? (
        <PdfLinkPreview
          pdf={document}
          preview={linkPreview.preview}
          onGo={(target) => {
            linkPreview.close();
            goToTarget(target);
            containerRef.current?.focus({ preventScroll: true });
          }}
          onBeside={(target) => {
            linkPreview.close();
            onBeside(target);
          }}
          onClose={linkPreview.close}
          onKeep={linkPreview.keep}
          onLeave={linkPreview.closeSoon}
        />
      ) : null}
      {ruler.on ? (
        <div className="sr-only" aria-live="polite">
          {ruler.note}
        </div>
      ) : null}
    </section>
  );
}
