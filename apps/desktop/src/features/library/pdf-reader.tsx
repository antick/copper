import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
  FileText,
  Highlighter,
  ListTree,
  Maximize,
  Minus,
  MoveHorizontal,
  Plus,
  Sparkles,
  SquareDashedMousePointer,
} from "lucide-react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  EventBus,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
} from "pdfjs-dist/web/pdf_viewer.mjs";
import "pdfjs-dist/web/pdf_viewer.css";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { IconButton } from "@/components/ui/icon-button";
import {
  openAssistant,
  useAssistantReady,
} from "@/features/assistant/assistant-store";
import { attachmentPlace } from "@/features/editor/attachment-place";
import { fileKeys } from "@/features/editor/file-keys";
import { useVaultImage } from "@/features/editor/use-vault-image";
import { changeNote } from "@/features/library/change-note";
import { companionNote } from "@/features/library/companion-note";
import {
  clearHighlightGroups,
  setHighlightGroup,
} from "@/features/library/highlight-registry";
import {
  areaBetween,
  areaPicture,
  areaStyle,
  type PageArea,
} from "@/features/library/pdf-area";
import {
  type Chapter,
  currentChapter,
  pdfContents,
} from "@/features/library/pdf-contents";
import {
  addHighlightToNote,
  findQuote,
  formatHighlight,
  linkTarget,
  normalizeQuote,
  occurrenceAt,
  type PdfHighlight,
  parseHighlights,
} from "@/features/library/pdf-highlights";
import { savedPage, savePage } from "@/features/library/pdf-last-page";
import {
  PDF_PAGE_EVENT,
  type PdfPageRequest,
  takePdfPage,
} from "@/features/library/pdf-page-requests";
import { indexTextLayer } from "@/features/library/text-layer-index";
import { useSettings } from "@/features/settings/settings-provider";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { subscribeToVaultFs } from "@/lib/copper/events";
import { isArchivedNote, unarchivedPath } from "../../../shared/vault-links";

import "./pdf-reader.css";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const MIN_SCALE = 0.25;
const MAX_SCALE = 5;
/** Apps write a new PDF in several steps; wait until it is quiet. */
const RELOAD_DELAY_MS = 300;
let readerCount = 0;

interface PendingHighlight {
  page: number;
  quote: string;
  occurrence: number;
  top: number;
  left: number;
  /** A box on the page instead of text. */
  area?: PageArea;
  error?: string;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "PasswordException") {
      return "This PDF is password protected.";
    }
    if (error.name === "InvalidPDFException") {
      return "This PDF is damaged or not a valid PDF.";
    }
    return error.message;
  }
  return "The PDF could not be opened.";
}

/** Marks saved boxes on a page. */
function drawAreas(
  page: Element | null | undefined,
  highlights: readonly PdfHighlight[],
  pageNumber: number,
) {
  if (!page) return;
  for (const old of page.querySelectorAll(":scope > .copper-pdf-area"))
    old.remove();
  for (const { area, page: own } of highlights) {
    if (!area || own !== pageNumber) continue;
    const mark = globalThis.document.createElement("div");
    mark.className = "copper-pdf-area";
    Object.assign(mark.style, areaStyle(area));
    page.append(mark);
  }
}

/** The box while it is drawn, cut to its page. */
function BoxOutline({
  from,
  to,
  page,
  frame,
}: {
  from: { x: number; y: number };
  to: { x: number; y: number };
  page: HTMLElement;
  frame: HTMLElement | null;
}) {
  const rect = page.getBoundingClientRect();
  const area = areaBetween(from, to, rect);
  const body = frame
    ?.querySelector(".copper-pdf-body")
    ?.getBoundingClientRect();
  if (!area || !body) return null;
  return (
    <div
      className="copper-pdf-area copper-pdf-area-new"
      style={{
        left: rect.left - body.left + (rect.width * area.x) / 1000,
        top: rect.top - body.top + (rect.height * area.y) / 1000,
        width: (rect.width * area.width) / 1000,
        height: (rect.height * area.height) / 1000,
      }}
    />
  );
}

function AreaPicture({ vaultId, quote }: { vaultId: string; quote: string }) {
  const file = /\]\(<?([^)>]+)>?\)/.exec(quote)?.[1];
  let path = file;
  try {
    path = file && decodeURIComponent(file);
  } catch {
    // A stray percent sign is part of the name.
  }
  const { url } = useVaultImage(vaultId, path);
  return url ? (
    <img className="copper-pdf-list-picture" src={url} alt="Saved area" />
  ) : (
    <span className="copper-pdf-list-quote">Saved area</span>
  );
}

function PasswordForm({
  filename,
  wrong,
  onSubmit,
}: {
  filename: string;
  wrong: boolean;
  onSubmit: (password: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  return (
    <div className="copper-image-state copper-pdf-locked">
      <strong>{filename} is protected</strong>
      <form
        className="copper-pdf-password"
        onSubmit={(event) => {
          event.preventDefault();
          if (text) onSubmit(text);
        }}
      >
        <label htmlFor={id}>Password</label>
        <input
          id={id}
          autoFocus
          type="password"
          autoComplete="off"
          value={text}
          aria-invalid={wrong || undefined}
          aria-describedby={`${id}-about`}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="copper-text-button" disabled={!text}>
          Open
        </button>
      </form>
      <span id={`${id}-about`} role={wrong ? "alert" : undefined}>
        {wrong
          ? "That password is wrong. Try again."
          : "Copper does not save the password."}
      </span>
    </div>
  );
}

export function PdfReader({
  vaultId,
  path,
  onOpenNote,
}: {
  vaultId: string;
  path: string;
  onOpenNote?: (notePath: string) => void;
}) {
  const queryClient = useQueryClient();
  const frameRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const pdfViewer = useRef<PDFViewer | null>(null);
  const eventBus = useRef<EventBus | null>(null);
  const highlightsRef = useRef<PdfHighlight[]>([]);
  const readerId = useMemo(() => {
    readerCount += 1;
    return `reader-${readerCount}:`;
  }, []);
  const findId = useId();
  const commentId = useId();
  const [document, setDocument] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const assistantReady = useAssistantReady();
  const [error, setError] = useState<string | null>(null);
  /** Goes up when the file changed on disk and must be read again. */
  const [version, setVersion] = useState(0);
  /** Page and zoom to go back to after that. */
  const kept = useRef<{ page: number; scale: string } | null>(null);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [scale, setScale] = useState(1);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState({ current: 0, total: 0 });
  const [pending, setPending] = useState<PendingHighlight | null>(null);
  const [comment, setComment] = useState("");
  const [composing, setComposing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [panel, setPanel] = useState<"highlights" | "contents" | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  /** Draws boxes instead of selecting text. */
  const [boxing, setBoxing] = useState(false);
  const [box, setBox] = useState<
    ({ x: number; y: number } & Partial<Record<"toX" | "toY", number>>) | null
  >(null);
  const boxPage = useRef<HTMLElement | null>(null);
  /** The PDF waits for its password. */
  const [locked, setLocked] = useState<{
    unlock: (password: string) => void;
    wrong: boolean;
  } | null>(null);
  /** Only in memory, to read a changed file again. */
  const password = useRef<string | undefined>(undefined);
  const links = useRef<PDFLinkService | null>(null);
  const { attachmentFolder } = useSettings();
  const [missing, setMissing] = useState<PdfHighlight[]>([]);
  const filename = path.split("/").at(-1) ?? path;

  const noteQuery = useQuery({
    queryKey: vaultKeys.libraryNote(vaultId, path),
    queryFn: () => copper.library.findNote(vaultId, path),
  });
  const notePath = noteQuery.data ?? null;
  const archived = Boolean(notePath && isArchivedNote(notePath));
  const noteContents = useQuery({
    queryKey: notePath
      ? fileKeys.detail(vaultId, notePath)
      : ["file", vaultId, "none"],
    queryFn: () => copper.files.read(vaultId, notePath ?? ""),
    enabled: Boolean(notePath),
  });
  const highlights = useMemo(
    () =>
      notePath && noteContents.data
        ? parseHighlights(noteContents.data[0], unarchivedPath(notePath), path)
        : [],
    [noteContents.data, notePath, path],
  );

  const drawPage = useCallback(
    (pageNumber: number) => {
      const layer = containerRef.current?.querySelector(
        `.page[data-page-number="${pageNumber}"] .textLayer`,
      );
      const key = `${readerId}${pageNumber}`;
      drawAreas(
        containerRef.current?.querySelector(
          `.page[data-page-number="${pageNumber}"]`,
        ),
        highlightsRef.current,
        pageNumber,
      );
      if (!layer) return setHighlightGroup(key, []);
      const index = indexTextLayer(layer);
      const ranges: Range[] = [];
      for (const highlight of highlightsRef.current) {
        if (highlight.page !== pageNumber || highlight.area) continue;
        const match = findQuote(
          index.text,
          highlight.quote,
          highlight.occurrence,
        );
        const range = match && index.range(match.start, match.end);
        if (range) ranges.push(range);
      }
      setHighlightGroup(key, ranges);
    },
    [readerId],
  );

  // Load the document and wire pdf.js's viewer, again for each version.
  // biome-ignore lint/correctness/useExhaustiveDependencies: version asks for a new read
  useEffect(() => {
    const container = containerRef.current;
    const viewerElement = viewerRef.current;
    if (!container || !viewerElement) return;
    let disposed = false;
    const listeners = new AbortController();
    let task: pdfjs.PDFDocumentLoadingTask | null = null;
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
    links.current = linkService;
    pdfViewer.current = viewer;
    eventBus.current = bus;
    setDocument(null);
    setError(null);
    setLocked(null);
    setChapters([]);

    bus.on("pagesinit", () => {
      const before = kept.current;
      kept.current = null;
      viewer.currentScaleValue = before?.scale ?? "page-width";
      const target =
        takePdfPage(vaultId, path) ??
        // The new file can be shorter.
        (before
          ? Math.min(before.page, viewer.pagesCount)
          : savedPage(vaultId, path));
      if (target && target <= viewer.pagesCount) {
        viewer.currentPageNumber = target;
      }
    });
    bus.on("pagechanging", (event: { pageNumber: number }) => {
      setPage(event.pageNumber);
      setPageInput(String(event.pageNumber));
      savePage(vaultId, path, event.pageNumber);
    });
    bus.on("scalechanging", (event: { scale: number }) =>
      setScale(event.scale),
    );
    bus.on("textlayerrendered", (event: { pageNumber: number }) =>
      drawPage(event.pageNumber),
    );
    // A new zoom draws the page again without the boxes on it.
    bus.on("pagerendered", (event: { pageNumber: number }) =>
      drawPage(event.pageNumber),
    );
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
    }) => {
      if (event.matchesCount) setMatches(event.matchesCount);
    };
    bus.on("updatefindmatchescount", onMatches);
    bus.on("updatefindcontrolstate", onMatches);

    void copper.files
      .readBinary(vaultId, path)
      .then((bytes) => {
        if (disposed) return null;
        task = pdfjs.getDocument({
          data: bytes,
          // The CSP blocks fetches, so nothing is loaded from URLs.
          useWasm: false,
          useWorkerFetch: false,
          useSystemFonts: true,
          enableXfa: false,
          ...(password.current === undefined
            ? {}
            : { password: password.current }),
        });
        task.onPassword = (
          update: (password: string) => void,
          reason: number,
        ) => {
          if (disposed) return;
          setLocked({
            wrong: reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD,
            unlock: (text) => {
              password.current = text;
              setLocked(null);
              update(text);
            },
          });
        };
        return task.promise;
      })
      .then((pdf) => {
        if (!pdf || disposed) return;
        viewer.setDocument(pdf);
        linkService.setDocument(pdf, null);
        setDocument(pdf);
        void pdfContents(pdf).then(
          (found) => {
            if (!disposed) setChapters(found);
          },
          () => undefined,
        );
      })
      .catch((reason: unknown) => {
        if (!disposed) setError(errorMessage(reason));
      });

    return () => {
      disposed = true;
      resized.disconnect();
      clearHighlightGroups(readerId);
      pdfViewer.current = null;
      links.current = null;
      eventBus.current = null;
      viewer.setDocument(null);
      linkService.setDocument(null);
      listeners.abort();
      void task?.destroy();
    };
  }, [drawPage, path, readerId, vaultId, version]);

  // Read the file again when it changes. A removed one then shows why it
  // can't be read, and comes back when the file does.
  useEffect(() => {
    let timer: number | undefined;
    const stop = subscribeToVaultFs((event) => {
      const paths = "path" in event ? [event.path] : [event.from, event.to];
      if (!paths.includes(path)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const viewer = pdfViewer.current;
        if (viewer?.pagesCount)
          kept.current = {
            page: viewer.currentPageNumber,
            scale: viewer.currentScaleValue,
          };
        setQuery("");
        setError(null);
        setVersion((current) => current + 1);
      }, RELOAD_DELAY_MS);
    });
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [path]);

  // Redraw rendered pages when the note's highlights change.
  useEffect(() => {
    highlightsRef.current = highlights;
    const pages = containerRef.current?.querySelectorAll(".page") ?? [];
    for (const element of pages) {
      const number = Number((element as HTMLElement).dataset.pageNumber);
      if (number) drawPage(number);
    }
  }, [drawPage, highlights]);

  // List highlights whose text is no longer on their page.
  useEffect(() => {
    if (!document || highlights.length === 0) {
      setMissing([]);
      return;
    }
    let cancelled = false;
    const pages = [...new Set(highlights.map((item) => item.page))];
    void Promise.all(
      pages.map(async (number) => {
        if (number > document.numPages) return [number, null] as const;
        const content = await (await document.getPage(number)).getTextContent();
        const text = content.items
          .map((item) => ("str" in item ? item.str : ""))
          .join("");
        return [number, text] as const;
      }),
    ).then((texts) => {
      if (cancelled) return;
      const byPage = new Map(texts);
      setMissing(
        highlights.filter((item) => {
          if (item.area)
            return !byPage.get(item.page) && item.page > document.numPages;
          const text = byPage.get(item.page);
          return !text || !findQuote(text, item.quote, item.occurrence);
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [document, highlights]);

  const onEscape = useEffectEvent(() => stopBoxing());
  useEffect(() => {
    if (!boxing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onEscape();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [boxing]);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(""), 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  // Links like `paper.pdf#page=3` while the reader is already open.
  useEffect(() => {
    function onRequest(event: Event) {
      const detail = (event as CustomEvent<PdfPageRequest>).detail;
      if (detail.vaultId !== vaultId || detail.path !== path) return;
      const viewer = pdfViewer.current;
      // Still loading: `pagesinit` takes the request when there are pages.
      if (!viewer?.pagesCount) return;
      const page = takePdfPage(vaultId, path);
      if (page && page <= viewer.pagesCount) {
        viewer.currentPageNumber = page;
      }
    }
    window.addEventListener(PDF_PAGE_EVENT, onRequest);
    return () => window.removeEventListener(PDF_PAGE_EVENT, onRequest);
  }, [path, vaultId]);

  function goTo(pageNumber: number) {
    const viewer = pdfViewer.current;
    if (!viewer || !document) return;
    viewer.currentPageNumber = Math.min(
      Math.max(1, Math.round(pageNumber)),
      document.numPages,
    );
  }

  function zoom(factor: number) {
    const viewer = pdfViewer.current;
    if (!viewer) return;
    viewer.currentScale = Math.min(
      MAX_SCALE,
      Math.max(MIN_SCALE, viewer.currentScale * factor),
    );
  }

  function find(findPrevious = false, again = true) {
    eventBus.current?.dispatch("find", {
      source: null,
      type: again ? "again" : "",
      query,
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious,
      matchDiacritics: false,
    });
  }

  function onSelectionEnd() {
    window.setTimeout(() => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
        if (!composing) setPending(null);
        return;
      }
      const range = selection.getRangeAt(0);
      const container = containerRef.current;
      const frame = frameRef.current;
      if (!container || !frame) return;
      const pageOf = (node: Node) =>
        (node instanceof Element
          ? node
          : node.parentElement
        )?.closest<HTMLElement>(".page");
      const startPage = pageOf(range.startContainer);
      const endPage = pageOf(range.endContainer);
      if (!startPage || !container.contains(startPage)) return;
      const quote = normalizeQuote(selection.toString());
      if (!quote) return;
      const rect = range.getBoundingClientRect();
      const box = frame.getBoundingClientRect();
      const position = {
        top: rect.bottom - box.top + 6,
        left: Math.min(
          Math.max(rect.left - box.left, 8),
          Math.max(box.width - 280, 8),
        ),
      };
      const pageNumber = Number(startPage.dataset.pageNumber);
      if (startPage !== endPage) {
        setPending({
          page: pageNumber,
          quote,
          occurrence: 1,
          ...position,
          error: "Select text on one page to highlight it.",
        });
        return;
      }
      const layer = startPage.querySelector(".textLayer");
      let occurrence = 1;
      if (layer) {
        const index = indexTextLayer(layer);
        const offset = index.offsetOf(range.startContainer, range.startOffset);
        if (offset !== null)
          occurrence = occurrenceAt(index.text, quote, offset);
      }
      setPending({ page: pageNumber, quote, occurrence, ...position });
    }, 0);
  }

  const place = (rect: DOMRect | { left: number; bottom: number }) => {
    const frame = frameRef.current?.getBoundingClientRect();
    return frame
      ? {
          top: Math.min(rect.bottom - frame.top + 6, frame.height - 60),
          left: Math.min(
            Math.max(rect.left - frame.left, 8),
            Math.max(frame.width - 280, 8),
          ),
        }
      : { top: 8, left: 8 };
  };

  function onBoxDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const page = globalThis.document
      .elementsFromPoint(event.clientX, event.clientY)
      .map((element) => element.closest<HTMLElement>(".page"))
      .find((element) => element && containerRef.current?.contains(element));
    setPending(null);
    if (!page) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    boxPage.current = page;
    setBox({ x: event.clientX, y: event.clientY });
  }

  function onBoxUp(event: React.PointerEvent<HTMLDivElement>) {
    const page = boxPage.current;
    boxPage.current = null;
    setBox(null);
    if (!page || !box) return;
    const rect = page.getBoundingClientRect();
    const area = areaBetween(box, { x: event.clientX, y: event.clientY }, rect);
    if (!area) return;
    setComment("");
    setComposing(false);
    setPending({
      page: Number(page.dataset.pageNumber),
      quote: "",
      occurrence: 1,
      area,
      ...place({
        left: rect.left + (rect.width * area.x) / 1000,
        bottom: rect.top + (rect.height * (area.y + area.height)) / 1000,
      }),
    });
  }

  function stopBoxing() {
    setBoxing(false);
    setBox(null);
    boxPage.current = null;
    if (pending?.area) cancelComment();
  }

  function cancelComment() {
    setComposing(false);
    setComment("");
    setPending(null);
  }

  async function saveHighlight(event?: FormEvent) {
    event?.preventDefault();
    if (!pending || pending.error || saving) return;
    setSaving(true);
    try {
      const target = await companionNote(queryClient, vaultId, path);
      let highlight: PdfHighlight = pending;
      if (pending.area) {
        if (!document) return;
        const picture = await copper.files.savePastedImage(
          vaultId,
          attachmentPlace(attachmentFolder, target),
          await areaPicture(document, pending.page, pending.area),
        );
        highlight = {
          ...pending,
          quote: `![Page ${pending.page} of ${filename.replace(/[[\]]/g, "")}](${linkTarget(picture)})`,
        };
      }
      const block = formatHighlight(
        highlight,
        target,
        path,
        composing ? comment : undefined,
      );
      await changeNote(queryClient, vaultId, target, (contents) =>
        addHighlightToNote(contents, block),
      );
      window.getSelection()?.removeAllRanges();
      setPending(null);
      setComposing(false);
      setComment("");
      setBoxing(false);
      setStatus(
        `Highlight saved to ${target.split("/").at(-1)}${archived ? ", which was restored from Archive" : ""}`,
      );
    } catch (reason) {
      setStatus(
        reason instanceof Error
          ? `Couldn’t save the highlight: ${reason.message}`
          : "Couldn’t save the highlight.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function openNote() {
    try {
      onOpenNote?.(await companionNote(queryClient, vaultId, path));
    } catch (reason) {
      setStatus(
        reason instanceof Error ? reason.message : "Couldn’t open the note.",
      );
    }
  }

  if (error) {
    return (
      <div className="copper-image-state" role="alert">
        <strong>Couldn’t open {filename}</strong>
        <span>{error}</span>
        <button
          type="button"
          className="copper-text-button"
          onClick={() =>
            void copper.library
              .openExternally(vaultId, path)
              .catch((reason: unknown) => setError(errorMessage(reason)))
          }
        >
          Open in system viewer
        </button>
      </div>
    );
  }

  const chapter = currentChapter(chapters, page);
  const shownBox =
    box && boxPage.current && box.toX !== undefined && box.toY !== undefined
      ? { page: boxPage.current, to: { x: box.toX, y: box.toY } }
      : null;
  const pageCount = document?.numPages ?? 0;
  return (
    <div className="copper-pdf-reader" ref={frameRef}>
      <div
        className="copper-pdf-toolbar"
        role="toolbar"
        aria-label="PDF reader"
      >
        <form
          className="copper-pdf-page"
          onSubmit={(event) => {
            event.preventDefault();
            goTo(Number(pageInput));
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
          <span>of {pageCount || "–"}</span>
        </form>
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
        <form
          className="copper-pdf-find"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            find(false);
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
              eventBus.current?.dispatch("find", {
                source: null,
                type: "",
                query: event.target.value,
                caseSensitive: false,
                entireWord: false,
                highlightAll: true,
                findPrevious: false,
                matchDiacritics: false,
              });
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.shiftKey) {
                event.preventDefault();
                find(true);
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
            onClick={() => find(true)}
          >
            <ChevronUp size={15} />
          </IconButton>
          <IconButton
            label="Next match"
            disabled={!query}
            onClick={() => find(false)}
          >
            <ChevronDown size={15} />
          </IconButton>
        </form>
        <div className="copper-pdf-group copper-pdf-trailing">
          <button
            type="button"
            className="copper-text-button"
            aria-expanded={panel === "contents"}
            disabled={!chapters.length}
            title={
              document && !chapters.length
                ? "This PDF has no contents"
                : undefined
            }
            onClick={() => setPanel(panel === "contents" ? null : "contents")}
          >
            <ListTree size={14} aria-hidden="true" />
            Contents
          </button>
          <button
            type="button"
            className="copper-text-button"
            aria-expanded={panel === "highlights"}
            onClick={() =>
              setPanel(panel === "highlights" ? null : "highlights")
            }
          >
            <Highlighter size={14} aria-hidden="true" />
            Highlights{highlights.length ? ` (${highlights.length})` : ""}
          </button>
          <button
            type="button"
            className="copper-text-button"
            disabled={noteQuery.isPending}
            onClick={() => void openNote()}
          >
            <FileText size={14} aria-hidden="true" />
            {archived ? "Restore note" : notePath ? "Open note" : "Create note"}
          </button>
          {assistantReady ? (
            <button
              type="button"
              className="copper-text-button"
              disabled={!document}
              onClick={() => openAssistant({ kind: "summary", path })}
            >
              <Sparkles size={14} aria-hidden="true" />
              Summarize
            </button>
          ) : null}
        </div>
      </div>
      <div className="copper-pdf-body">
        <div
          className="copper-pdf-scroll"
          ref={containerRef}
          onMouseUp={onSelectionEnd}
          onKeyUp={(event) => {
            if (event.shiftKey) onSelectionEnd();
          }}
        >
          <div className="pdfViewer" ref={viewerRef} />
        </div>
        {boxing ? (
          <div
            className="copper-pdf-box-layer"
            data-panel={panel ? true : undefined}
            onPointerDown={onBoxDown}
            onPointerMove={(event) => {
              if (box)
                setBox({ ...box, toX: event.clientX, toY: event.clientY });
            }}
            onPointerUp={onBoxUp}
            onPointerCancel={() => setBox(null)}
            // The pages still scroll while a box is drawn.
            onWheel={(event) => {
              containerRef.current?.scrollBy(event.deltaX, event.deltaY);
            }}
          >
            {shownBox ? (
              <BoxOutline
                from={box as { x: number; y: number }}
                to={shownBox.to}
                page={shownBox.page}
                frame={frameRef.current}
              />
            ) : null}
            <p>Draw a box around what you want to keep. Esc stops.</p>
          </div>
        ) : null}
        {panel === "contents" ? (
          <nav className="copper-pdf-list" aria-label="Contents">
            <ul>
              {chapters.map((item, index) => (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: titles repeat and the order is fixed
                  key={index}
                >
                  <button
                    type="button"
                    aria-current={index === chapter || undefined}
                    disabled={item.page === null}
                    style={{ paddingLeft: 8 + Math.min(item.level, 5) * 14 }}
                    onClick={() => {
                      // The viewer goes to the place on the page.
                      if (item.target && links.current?.goToDestination)
                        void links.current.goToDestination(item.target);
                      else if (item.page) goTo(item.page);
                    }}
                  >
                    <span className="copper-pdf-chapter">
                      <span>{item.title}</span>
                      <span className="copper-pdf-list-page">{item.page}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {panel === "highlights" ? (
          <aside className="copper-pdf-list" aria-label="Highlights">
            {highlights.length === 0 ? (
              <p className="copper-empty">
                Select text in the PDF and choose Highlight, or draw a box with
                the area button.
              </p>
            ) : (
              <ul>
                {highlights.map((item) => {
                  const lost = missing.includes(item);
                  return (
                    <li key={`${item.page}:${item.occurrence}:${item.quote}`}>
                      <button type="button" onClick={() => goTo(item.page)}>
                        {item.area ? (
                          <AreaPicture vaultId={vaultId} quote={item.quote} />
                        ) : (
                          <span className="copper-pdf-list-quote">
                            {item.quote}
                          </span>
                        )}
                        <span className="copper-pdf-list-page">
                          p. {item.page}
                          {lost ? " · not found on page" : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        ) : null}
      </div>
      {locked ? (
        <PasswordForm
          filename={filename}
          wrong={locked.wrong}
          onSubmit={locked.unlock}
        />
      ) : !document ? (
        <div className="copper-pdf-loading" role="status">
          Opening {filename}…
        </div>
      ) : null}
      {pending ? (
        <div
          className="copper-pdf-popover"
          style={{ top: pending.top, left: pending.left }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {pending.error ? (
            <p role="alert">{pending.error}</p>
          ) : composing ? (
            <form onSubmit={(event) => void saveHighlight(event)}>
              <label htmlFor={commentId}>Comment (optional)</label>
              <textarea
                id={commentId}
                rows={3}
                autoFocus
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    (event.metaKey || event.ctrlKey)
                  ) {
                    void saveHighlight();
                  }
                  if (event.key === "Escape") {
                    cancelComment();
                  }
                }}
              />
              <div className="copper-pdf-popover-actions">
                <button
                  type="button"
                  className="copper-text-button"
                  onClick={cancelComment}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="copper-text-button"
                  disabled={saving}
                >
                  Save highlight
                </button>
              </div>
            </form>
          ) : (
            <div className="copper-pdf-popover-actions">
              <button
                type="button"
                className="copper-text-button"
                disabled={saving}
                onClick={() => void saveHighlight()}
              >
                <Highlighter size={14} aria-hidden="true" />
                {pending.area ? "Save picture" : "Highlight"}
              </button>
              <button
                type="button"
                className="copper-text-button"
                onClick={() => setComposing(true)}
              >
                Add comment…
              </button>
              {assistantReady && !pending.area ? (
                <button
                  type="button"
                  className="copper-text-button"
                  onClick={() => {
                    openAssistant({
                      kind: "explain",
                      path,
                      quote: pending.quote,
                      page: pending.page,
                    });
                    setPending(null);
                  }}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  Explain
                </button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
      <div className="sr-only" role="status" aria-live="polite">
        {status}
      </div>
      {status ? (
        <div className="copper-pdf-status" aria-hidden="true">
          {status}
        </div>
      ) : null}
    </div>
  );
}
