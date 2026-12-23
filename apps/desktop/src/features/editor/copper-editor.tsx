import { openSearchPanel } from "@codemirror/search";
import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from "react";
import {
  createCopperEditor,
  reconfigureCopperEditor,
  setCopperEditorReadOnly,
  syncCopperEditorDocument,
} from "@/features/editor/create-editor";
import {
  type DocumentWriteDetail,
  isDocumentWriteLocked,
  waitForDocumentWrite,
} from "@/features/editor/document-write-lock";
import type { EditorLink } from "@/features/editor/extensions/link-clicks";
import { ExternalChangeBanner } from "@/features/editor/external-change-banner";
import { loadVaultImage } from "@/features/editor/load-vault-image";
import {
  loadFirstCandidate,
  noteImageCandidates,
} from "@/features/editor/note-image-path";
import { UnavailableDocumentDraft } from "@/features/editor/unavailable-document-draft";
import {
  type DocumentSaveStatus,
  useEditorDocument,
} from "@/features/editor/use-editor-document";
import { exportNote } from "@/features/export/note-export";
import type { SupportedFileKind } from "@/features/file-tree/types";
import { resolveNoteLink } from "@/features/journal/journal-notes";
import {
  pdfPageLink,
  requestPdfPage,
} from "@/features/library/pdf-page-requests";
import { useSettings } from "@/features/settings/settings-provider";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import type { FlushDocumentsDetail } from "@/lib/copper/events";
import type { SearchHit } from "@/lib/copper/search";
import {
  DOCUMENT_WRITE_EVENT,
  MISSING_DOCUMENT_MESSAGE,
} from "../../../shared/document-save";

const Reader = lazy(() =>
  import("@/reader/reader").then((m) => ({ default: m.Reader })),
);
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif)$/i;

export function CopperEditor({
  vaultId,
  path,
  livePreviewEnabled = true,
  fileKind = "markdown",
  reading,
  onEdit,
  onLink,
  onSaveStatus,
  onInteraction,
  focused = true,
}: {
  vaultId: string;
  path: string;
  livePreviewEnabled?: boolean;
  fileKind?: SupportedFileKind;
  reading?: boolean;
  onEdit?: () => void;
  onLink?: (path: string) => void;
  onSaveStatus?: (status: DocumentSaveStatus) => void;
  onInteraction?: () => void;
  /** Only the focused editor of a split answers in-file search. */
  focused?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<ReturnType<typeof createCopperEditor> | null>(null);
  const settings = useSettings();
  const document = useEditorDocument(vaultId, path, onSaveStatus);
  const queryClient = useQueryClient();
  const current = useRef({
    document,
    settings,
    onInteraction,
    focused,
    onLink,
  });
  current.current = { document, settings, onInteraction, focused, onLink };
  const { scheduleSave } = document;

  useEffect(() => {
    const flush = () => void scheduleSave.flush().catch(() => undefined);
    const flushRequest = (event: Event) => {
      const request = event as CustomEvent<{
        handled: boolean;
        resolve: () => void;
        reject: (error: unknown) => void;
      }>;
      request.detail.handled = true;
      void scheduleSave
        .flush()
        .then(request.detail.resolve, request.detail.reject);
    };
    const flushAll = (event: Event) => {
      const detail = (event as CustomEvent<FlushDocumentsDetail>).detail;
      if (detail.vaultId !== undefined && detail.vaultId !== vaultId) return;
      detail.enqueue(scheduleSave.flush());
    };
    const search = () => {
      if (viewRef.current && current.current.focused)
        openSearchPanel(viewRef.current);
    };
    const write = (event: Event) => {
      const detail = (event as CustomEvent<DocumentWriteDetail>).detail;
      if (detail.vaultId !== vaultId || detail.path !== path) return;
      const view = viewRef.current;
      if (!view) return;
      if (detail.payload && !current.current.document.draft()) {
        current.current.document.acceptRevision(detail.payload[1]);
        syncCopperEditorDocument(view, detail.payload[0]);
      }
      setCopperEditorReadOnly(view, detail.locked);
    };
    window.addEventListener(DOCUMENT_WRITE_EVENT, write);
    window.addEventListener("copper:save-document", flush);
    window.addEventListener("copper:flush-document", flushRequest);
    window.addEventListener("copper:flush-documents", flushAll);
    window.addEventListener("copper:search-document", search);
    return () => {
      window.removeEventListener(DOCUMENT_WRITE_EVENT, write);
      window.removeEventListener("copper:save-document", flush);
      window.removeEventListener("copper:flush-document", flushRequest);
      window.removeEventListener("copper:flush-documents", flushAll);
      window.removeEventListener("copper:search-document", search);
    };
  }, [scheduleSave, path, vaultId]);

  /** Cmd/Ctrl+click in the editor, matching reading mode's link behavior. */
  async function openEditorLink(link: EditorLink) {
    if (link.kind === "url") {
      await window.copperDesktop?.openExternal?.(link.target);
      return;
    }
    if (link.kind === "wiki") {
      const notes =
        queryClient.getQueryData<SearchHit[]>(
          vaultKeys.notes(vaultId, "all"),
        ) ?? [];
      const target =
        resolveNoteLink(notes, link.target) ??
        (await copper.search.notePathByTitle(
          vaultId,
          link.target.split("#")[0]?.trim() ?? link.target,
        ));
      if (!target) throw new Error(`No note named “${link.target}”.`);
      current.current.onLink?.(target);
      return;
    }
    const target = relativePath(path, link.target);
    const page = pdfPageLink(link.target);
    if (page) requestPdfPage({ vaultId, path: target, page: page.page });
    current.current.onLink?.(target);
  }

  // The editor is created once; the ref keeps the latest link handler.
  const openLinkRef = useRef(openEditorLink);
  openLinkRef.current = openEditorLink;

  useLayoutEffect(() => {
    const host = hostRef.current;
    const payload = document.query.data;
    if (
      !host ||
      !payload ||
      document.initializing ||
      document.initialReadFailed ||
      document.missing
    )
      return;
    if (viewRef.current) {
      const next = payload[0];
      const view = viewRef.current;
      if (
        !document.draft() &&
        !scheduleSave.hasPending() &&
        next !== view.state.doc.toString()
      ) {
        syncCopperEditorDocument(view, next);
      }
      return;
    }
    const view = createCopperEditor({
      parent: host,
      doc: document.draft()?.contents ?? payload[0],
      path,
      mode: fileKind === "markdown" ? "markdown" : "source",
      livePreviewEnabled: fileKind === "markdown" && livePreviewEnabled,
      wrapping: settings.wrapping,
      loadImage: (imagePath) => loadNoteImage(vaultId, path, imagePath),
      onDocChanged: (contents) => {
        current.current.onInteraction?.();
        current.current.document.changed(contents);
      },
      onOpenLink: (link) => {
        void openLinkRef
          .current(link)
          .catch((cause: unknown) =>
            current.current.document.setError(
              cause instanceof Error ? cause.message : String(cause),
            ),
          );
      },
      onDropPaths:
        fileKind === "markdown"
          ? (paths) => {
              void (async () => {
                for (const source of paths) {
                  const relative = await copper.files.importAttachment(
                    vaultId,
                    source,
                    current.current.settings.attachmentFolder,
                  );
                  await waitForDocumentWrite(vaultId, path);
                  if (viewRef.current !== view) return;
                  const name = relative.split("/").at(-1) ?? relative;
                  const insert = IMAGE_EXT.test(relative)
                    ? `![${name}](${relative})`
                    : `[${name}](${relative})`;
                  view.dispatch({
                    changes: {
                      from: view.state.selection.main.head,
                      insert: `${insert}\n`,
                    },
                  });
                }
              })().catch((cause) => {
                current.current.document.setError(
                  cause instanceof Error
                    ? cause.message
                    : "The attachment could not be imported. Please try again.",
                );
              });
            }
          : undefined,
    });
    viewRef.current = view;
    setCopperEditorReadOnly(view, isDocumentWriteLocked(vaultId, path));
  }, [
    document.query.data,
    document.draft,
    document.initialReadFailed,
    document.initializing,
    document.missing,
    fileKind,
    livePreviewEnabled,
    path,
    scheduleSave,
    settings.wrapping,
    vaultId,
  ]);

  useLayoutEffect(() => {
    if (!document.missing) return;
    viewRef.current?.destroy();
    viewRef.current = null;
  }, [document.missing]);

  useLayoutEffect(() => {
    if (viewRef.current)
      reconfigureCopperEditor(
        viewRef.current,
        livePreviewEnabled,
        settings.wrapping,
      );
  }, [livePreviewEnabled, settings.wrapping]);
  useLayoutEffect(
    () => () => {
      viewRef.current?.destroy();
      viewRef.current = null;
    },
    [],
  );

  if (
    document.missing ||
    document.initialReadFailed ||
    (document.query.isError && !document.query.data)
  ) {
    return (
      <UnavailableDocumentDraft
        contents={document.draft()?.contents}
        message={
          document.missing
            ? MISSING_DOCUMENT_MESSAGE
            : document.query.error instanceof Error
              ? document.query.error.message
              : undefined
        }
        onDiscard={document.discardRecovery}
        onRetry={document.missing ? undefined : () => document.query.refetch()}
      />
    );
  }
  if (!document.query.data || document.initializing)
    return <div className="copper-empty">Opening file…</div>;
  return (
    <div className="copper-editor-document">
      <ExternalChangeBanner
        visible={document.conflict}
        onReload={document.reload}
        onKeep={document.keep}
      />
      {document.error && !document.conflict ? (
        <div role="alert" className="copper-conflict-banner">
          {document.error} Your draft is kept.{" "}
          <button
            type="button"
            onClick={() => void scheduleSave.flush().catch(() => undefined)}
          >
            Retry save
          </button>
        </div>
      ) : null}
      {reading && onEdit && (
        <Suspense fallback="Opening reader…">
          <Reader
            identity={`${vaultId}:${path}`}
            name={path.split("/").at(-1) ?? path}
            source={document.draft()?.contents ?? document.query.data[0]}
            edit={onEdit}
            exportDocument={async (format) =>
              (await exportNote(vaultId, path, format)) === "saved"
                ? `${format === "pdf" ? "PDF" : "HTML"} export saved`
                : "Export canceled"
            }
            reorder={(text) => {
              const view = viewRef.current;
              if (!view || view.state.readOnly || document.conflict)
                return window.alert(
                  "Resolve pending changes before moving sections.",
                );
              view.dispatch({
                changes: { from: 0, to: view.state.doc.length, insert: text },
              });
            }}
            image={(ref) => loadNoteImage(vaultId, path, ref)}
            link={(ref) => {
              try {
                const target = relativePath(path, ref);
                // `paper.pdf#page=3` opens the reader at that page.
                const page = pdfPageLink(ref);
                if (page)
                  requestPdfPage({ vaultId, path: target, page: page.page });
                onLink?.(target);
              } catch (e) {
                window.alert(String(e));
              }
            }}
            issue={(text) => {
              if (confirm("Create an issue from this selection?"))
                void copper.tasks
                  .createIssue(vaultId, {
                    title: text.split("\n")[0].slice(0, 100),
                    body: text,
                  })
                  .then(() => window.alert("Issue created"))
                  .catch((e) => window.alert(String(e)));
            }}
          />
        </Suspense>
      )}
      <div
        style={reading ? { display: "none" } : undefined}
        ref={hostRef}
        className="copper-editor-host"
        data-testid="copper-editor"
      />
    </div>
  );
}

function relativePath(path: string, ref: string) {
  const parts = path.split("/").slice(0, -1);
  for (const piece of decodeURIComponent(ref.split(/[?#]/)[0]).split("/")) {
    if (piece === "..") {
      if (!parts.pop()) throw Error("Outside Vault");
    } else if (piece && piece !== ".") parts.push(piece);
  }
  return parts.join("/");
}

/** Load an image a note refers to, from the note's folder or the Vault root. */
async function loadNoteImage(vaultId: string, notePath: string, ref: string) {
  const image = await loadFirstCandidate(
    noteImageCandidates(notePath, ref),
    (candidate) => loadVaultImage(vaultId, candidate),
  );
  return image.url;
}
