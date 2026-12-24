import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
  FileText,
  Highlighter,
  Minus,
  MoveHorizontal,
  Plus,
  Sparkles,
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
import { fileKeys } from "@/features/editor/file-keys";
import { changeNote } from "@/features/library/change-note";
import { companionNote } from "@/features/library/companion-note";
import {
  clearHighlightGroups,
  setHighlightGroup,
} from "@/features/library/highlight-registry";
import {
  addHighlightToNote,
  findQuote,
  formatHighlight,
  normalizeQuote,
  occurrenceAt,
  type PdfHighlight,
  parseHighlights,
} from "@/features/library/pdf-highlights";
import {
  PDF_PAGE_EVENT,
  type PdfPageRequest,
  takePdfPage,
} from "@/features/library/pdf-page-requests";
import { indexTextLayer } from "@/features/library/text-layer-index";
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
  error?: string;
}

function pageKey(vaultId: string, path: string) {
  return `pdf:${vaultId}:${path}`;
}

function savedPage(vaultId: string, path: string): number | null {
  try {
    const page = Number(localStorage.getItem(pageKey(vaultId, path)));
    return Number.isInteger(page) && page > 0 ? page : null;
  } catch {
    return null;
  }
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
  const [listOpen, setListOpen] = useState(false);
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
      if (!layer) return setHighlightGroup(key, []);
      const index = indexTextLayer(layer);
      const ranges: Range[] = [];
      for (const highlight of highlightsRef.current) {
        if (highlight.page !== pageNumber) continue;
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
    pdfViewer.current = viewer;
    eventBus.current = bus;
    setDocument(null);
    setError(null);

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
      try {
        localStorage.setItem(pageKey(vaultId, path), String(event.pageNumber));
      } catch {
        // Storage can be full or disabled; the page is only a convenience.
      }
    });
    bus.on("scalechanging", (event: { scale: number }) =>
      setScale(event.scale),
    );
    bus.on("textlayerrendered", (event: { pageNumber: number }) =>
      drawPage(event.pageNumber),
    );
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
        });
        return task.promise;
      })
      .then((pdf) => {
        if (!pdf || disposed) return;
        viewer.setDocument(pdf);
        linkService.setDocument(pdf, null);
        setDocument(pdf);
      })
      .catch((reason: unknown) => {
        if (!disposed) setError(errorMessage(reason));
      });

    return () => {
      disposed = true;
      clearHighlightGroups(readerId);
      pdfViewer.current = null;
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
          const text = byPage.get(item.page);
          return !text || !findQuote(text, item.quote, item.occurrence);
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [document, highlights]);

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
      const block = formatHighlight(
        pending,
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
            aria-expanded={listOpen}
            onClick={() => setListOpen((open) => !open)}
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
        {listOpen ? (
          <aside className="copper-pdf-list" aria-label="Highlights">
            {highlights.length === 0 ? (
              <p className="copper-empty">
                Select text in the PDF and choose Highlight.
              </p>
            ) : (
              <ul>
                {highlights.map((item) => {
                  const lost = missing.includes(item);
                  return (
                    <li key={`${item.page}:${item.occurrence}:${item.quote}`}>
                      <button type="button" onClick={() => goTo(item.page)}>
                        <span className="copper-pdf-list-quote">
                          {item.quote}
                        </span>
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
      {!document ? (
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
                Highlight
              </button>
              <button
                type="button"
                className="copper-text-button"
                onClick={() => setComposing(true)}
              >
                Add comment…
              </button>
              {assistantReady ? (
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
