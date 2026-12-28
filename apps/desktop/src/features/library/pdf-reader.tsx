import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Columns2,
  FileText,
  Highlighter,
  ListTree,
  Moon,
  Sparkles,
} from "lucide-react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "pdfjs-dist/web/pdf_viewer.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { SplitDivider } from "@/components/shell/split-divider";
import {
  openAssistant,
  useAssistantReady,
} from "@/features/assistant/assistant-store";
import { attachmentPlace } from "@/features/editor/attachment-place";
import { fileKeys } from "@/features/editor/file-keys";
import { changeNote } from "@/features/library/change-note";
import { companionNote } from "@/features/library/companion-note";
import { areaPicture } from "@/features/library/pdf-area";
import {
  lastColor,
  type PdfColor,
  rememberColor,
} from "@/features/library/pdf-colors";
import {
  type Chapter,
  currentChapter,
  pdfContents,
} from "@/features/library/pdf-contents";
import type { PdfTarget } from "@/features/library/pdf-destination";
import {
  addHighlightToNote,
  findQuote,
  formatHighlight,
  linkTarget,
  type PdfHighlight,
  parseHighlights,
  recolorHighlight,
} from "@/features/library/pdf-highlights";
import { ContentsList, HighlightsList } from "@/features/library/pdf-lists";
import { PdfPane, type PdfPaneHandle } from "@/features/library/pdf-pane";
import { PasswordForm } from "@/features/library/pdf-password-form";
import type { PdfPlace } from "@/features/library/pdf-place";
import type { PendingHighlight } from "@/features/library/pdf-selection";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { subscribeToVaultFs } from "@/lib/copper/events";
import { isArchivedNote, unarchivedPath } from "../../../shared/vault-links";

import "./pdf-reader.css";
import "./pdf-panes.css";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Apps write a new PDF in several steps; wait until it is quiet. */
const RELOAD_DELAY_MS = 300;
/** Least width of a place when two are beside each other. */
const MIN_PANE_PX = 280;

type Side = "main" | "second";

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
  const settings = useSettings();
  const saveSettings = useSaveSettings();
  const panesRef = useRef<HTMLDivElement>(null);
  const panes = {
    main: useRef<PdfPaneHandle>(null),
    second: useRef<PdfPaneHandle>(null),
  };
  /** Where the panes go back to after the file changed on disk. */
  const kept = {
    main: useRef<PdfPlace | null>(null),
    second: useRef<PdfPlace | null>(null),
  };
  const [loaded, setLoaded] = useState<{
    pdf: pdfjs.PDFDocumentProxy;
    task: pdfjs.PDFDocumentLoadingTask;
  } | null>(null);
  const document = loaded?.pdf ?? null;
  const assistantReady = useAssistantReady();
  const [error, setError] = useState<string | null>(null);
  /** Goes up when the file changed on disk and must be read again. */
  const [version, setVersion] = useState(0);
  const [pages, setPages] = useState<Record<Side, number>>({
    main: 1,
    second: 1,
  });
  /** The pane that the contents and the highlights go to. */
  const [active, setActive] = useState<Side>("main");
  /** Where the second place starts, while it is open. */
  const [second, setSecond] = useState<{ start: PdfTarget | PdfPlace } | null>(
    null,
  );
  const [sizes, setSizes] = useState<readonly number[]>([0.5, 0.5]);
  const [color, setColor] = useState<PdfColor>(lastColor);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [panel, setPanel] = useState<"highlights" | "contents" | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  /** The PDF waits for its password. */
  const [locked, setLocked] = useState<{
    unlock: (password: string) => void;
    wrong: boolean;
  } | null>(null);
  /** Only in memory, to read a changed file again. */
  const password = useRef<string | undefined>(undefined);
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

  // Read the file, again for each version. The panes show it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: version asks for a new read
  useEffect(() => {
    let disposed = false;
    let task: pdfjs.PDFDocumentLoadingTask | null = null;
    setLoaded(null);
    setError(null);
    setLocked(null);
    setChapters([]);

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
        if (!pdf || !task || disposed) return;
        setLoaded({ pdf, task });
        // From here the task ends with the document.
        task = null;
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
      void task?.destroy();
    };
  }, [path, vaultId, version]);

  // The panes let go of a document first, in the same moment.
  useEffect(() => {
    if (!loaded) return;
    return () => queueMicrotask(() => void loaded.task.destroy());
  }, [loaded]);

  // Read the file again when it changes. A removed one then shows why it
  // can't be read, and comes back when the file does.
  useEffect(() => {
    let timer: number | undefined;
    const stop = subscribeToVaultFs((event) => {
      const paths = "path" in event ? [event.path] : [event.from, event.to];
      if (!paths.includes(path)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setVersion((current) => current + 1);
      }, RELOAD_DELAY_MS);
    });
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [path]);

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

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(""), 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  function openSecond(start: PdfTarget | PdfPlace) {
    // The pane kept its last place when it closed.
    kept.second.current = null;
    // The viewer tells about a page only when it is not the first.
    setPages((now) => ({ ...now, second: 1 }));
    setSecond({ start });
  }

  function openBeside(from: Side, target: PdfTarget) {
    const other = from === "main" ? "second" : "main";
    if (panes[other].current) {
      panes[other].current.goToTarget(target);
      panes[other].current.focus();
    } else openSecond(target);
  }

  // A second place that a link opened takes the focus from the link.
  useEffect(() => {
    if (!second) return;
    panes.second.current?.focus();
  }, [second, panes.second]);

  function closeSecond() {
    setSecond(null);
    setActive("main");
    panes.main.current?.focus();
  }

  async function saveHighlight(
    pending: PendingHighlight,
    comment?: string,
  ): Promise<boolean> {
    if (saving) return false;
    setSaving(true);
    try {
      const target = await companionNote(queryClient, vaultId, path);
      const { page, occurrence, area } = pending;
      let { quote } = pending;
      if (area) {
        if (!document) return false;
        const picture = await copper.files.savePastedImage(
          vaultId,
          attachmentPlace(settings.attachmentFolder, target),
          await areaPicture(document, page, area),
        );
        quote = `![Page ${page} of ${filename.replace(/[[\]]/g, "")}](${linkTarget(picture)})`;
      }
      const block = formatHighlight(
        { quote, page, occurrence, area, color },
        target,
        path,
        comment,
      );
      await changeNote(queryClient, vaultId, target, (contents) =>
        addHighlightToNote(contents, block),
      );
      setStatus(
        `Highlight saved to ${target.split("/").at(-1)}${archived ? ", which was restored from Archive" : ""}`,
      );
      return true;
    } catch (reason) {
      setStatus(
        reason instanceof Error
          ? `Couldn’t save the highlight: ${reason.message}`
          : "Couldn’t save the highlight.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function changeColor(highlight: PdfHighlight, next: PdfColor) {
    if (saving || next === (highlight.color ?? "yellow")) return;
    setSaving(true);
    try {
      const target = await companionNote(queryClient, vaultId, path);
      await changeNote(queryClient, vaultId, target, (contents) =>
        recolorHighlight(contents, target, path, highlight, next),
      );
      setStatus("Color changed");
    } catch (reason) {
      setStatus(
        `Couldn’t change the color${reason instanceof Error ? `: ${reason.message}` : "."}`,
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

  const shared = {
    vaultId,
    path,
    document,
    highlights,
    color,
    saving,
    dark: settings.darkPdfPages,
    onColor: (next: PdfColor) => {
      setColor(next);
      rememberColor(next);
    },
    onSave: saveHighlight,
    onExplain: assistantReady
      ? (quote: string, page: number) =>
          openAssistant({ kind: "explain", path, quote, page })
      : undefined,
  };
  const list =
    panel === "contents" ? (
      <ContentsList
        chapters={chapters}
        current={currentChapter(chapters, pages[active])}
        onOpen={(chapter) => {
          // The viewer goes to the place on the page.
          if (chapter.target) panes[active].current?.goToTarget(chapter.target);
          else if (chapter.page) panes[active].current?.goToPage(chapter.page);
        }}
      />
    ) : panel === "highlights" ? (
      <HighlightsList
        vaultId={vaultId}
        highlights={highlights}
        missing={missing}
        saving={saving}
        onOpen={(highlight) => panes[active].current?.goToPage(highlight.page)}
        onColor={(highlight, next) => void changeColor(highlight, next)}
      />
    ) : null;
  return (
    <div
      className="copper-pdf-reader"
      data-dark-pages={settings.darkPdfPages || undefined}
    >
      <div
        className="copper-pdf-panes"
        ref={panesRef}
        data-two={second ? true : undefined}
        style={
          second
            ? ({
                "--copper-pdf-first": sizes[0],
                "--copper-pdf-second": sizes[1],
              } as React.CSSProperties)
            : undefined
        }
      >
        <PdfPane
          {...shared}
          ref={panes.main}
          kept={kept.main}
          main
          title={second ? "Reading" : undefined}
          body={list}
          onBeside={(target) => openBeside("main", target)}
          onPage={(page) => setPages((now) => ({ ...now, main: page }))}
          // Focus in the list must not change where the list leads.
          onActive={(inList) => {
            if (!inList) setActive("main");
          }}
          trailing={
            <>
              <button
                type="button"
                className="copper-text-button"
                aria-pressed={settings.darkPdfPages}
                title="Dark pages"
                disabled={saveSettings.isPending}
                onClick={() =>
                  saveSettings.mutate(
                    { ...settings, darkPdfPages: !settings.darkPdfPages },
                    {
                      onError: () =>
                        setStatus("Couldn’t save the choice for dark pages."),
                    },
                  )
                }
              >
                <Moon size={14} aria-hidden="true" />
                <span className="copper-pdf-label-extra">Dark pages</span>
              </button>
              <button
                type="button"
                className="copper-text-button"
                aria-pressed={Boolean(second)}
                title="Show a second place of this PDF"
                disabled={!document}
                onClick={() => {
                  if (second) return closeSecond();
                  const start = panes.main.current?.place();
                  if (start) openSecond({ ...start, scale: undefined });
                }}
              >
                <Columns2 size={14} aria-hidden="true" />
                <span className="copper-pdf-label-extra">Second place</span>
              </button>
              <button
                type="button"
                className="copper-text-button"
                aria-expanded={panel === "contents"}
                disabled={!chapters.length}
                title={
                  document && !chapters.length
                    ? "This PDF has no contents"
                    : "Contents"
                }
                onClick={() =>
                  setPanel(panel === "contents" ? null : "contents")
                }
              >
                <ListTree size={14} aria-hidden="true" />
                <span className="copper-pdf-label">Contents</span>
              </button>
              <button
                type="button"
                className="copper-text-button"
                aria-expanded={panel === "highlights"}
                title="Highlights"
                onClick={() =>
                  setPanel(panel === "highlights" ? null : "highlights")
                }
              >
                <Highlighter size={14} aria-hidden="true" />
                <span className="copper-pdf-label">
                  Highlights
                  {highlights.length ? ` (${highlights.length})` : ""}
                </span>
              </button>
              <button
                type="button"
                className="copper-text-button"
                title="Note of this PDF"
                disabled={noteQuery.isPending}
                onClick={() => void openNote()}
              >
                <FileText size={14} aria-hidden="true" />
                <span className="copper-pdf-label">
                  {archived
                    ? "Restore note"
                    : notePath
                      ? "Open note"
                      : "Create note"}
                </span>
              </button>
              {assistantReady ? (
                <button
                  type="button"
                  className="copper-text-button"
                  title="Summarize"
                  disabled={!document}
                  onClick={() => openAssistant({ kind: "summary", path })}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <span className="copper-pdf-label">Summarize</span>
                </button>
              ) : null}
            </>
          }
        />
        {second ? (
          <>
            <SplitDivider
              index={0}
              sizes={sizes}
              containerRef={panesRef}
              minPanePx={MIN_PANE_PX}
              label="Resize the two places"
              onResize={setSizes}
            />
            <PdfPane
              {...shared}
              ref={panes.second}
              kept={kept.second}
              main={false}
              title="Reference"
              start={second.start}
              onBeside={(target) => openBeside("second", target)}
              onPage={(page) => setPages((now) => ({ ...now, second: page }))}
              onActive={() => setActive("second")}
              onClose={closeSecond}
            />
          </>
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
