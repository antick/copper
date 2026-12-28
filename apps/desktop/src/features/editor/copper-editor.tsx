import { openSearchPanel } from "@codemirror/search";
import type { EditorView } from "@codemirror/view";
import { useQueryClient } from "@tanstack/react-query";
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { showNotice } from "@/components/shell/notice";
import {
  attachmentPlace,
  savePicture,
} from "@/features/editor/attachment-place";
import {
  createCopperEditor,
  reconfigureCopperEditor,
  setCopperEditorCalculations,
  setCopperEditorPrivate,
  setCopperEditorQuiet,
  setCopperEditorReadOnly,
  setCopperEditorSpellCheck,
  setCopperEditorVim,
  syncCopperEditorDocument,
} from "@/features/editor/create-editor";
import { CutsPanel } from "@/features/editor/cuts-panel";
import {
  type DocumentWriteDetail,
  isDocumentWriteLocked,
  waitForDocumentWrite,
} from "@/features/editor/document-write-lock";
import { followEditorCommands } from "@/features/editor/editor-commands";
import {
  EditorContextMenu,
  type PictureAction,
} from "@/features/editor/editor-context-menu";
import { EncodingBanner } from "@/features/editor/encoding-banner";
import { foldPlace } from "@/features/editor/extensions/lasting-folds";
import type { EditorLink } from "@/features/editor/extensions/link-clicks";
import { suggestedLink } from "@/features/editor/extensions/link-completions";
import type { EmbedKind } from "@/features/editor/extensions/live-blocks";
import {
  findHeading,
  goToHeading,
  type NoteHeading,
} from "@/features/editor/extensions/note-headings";
import {
  type Rewrite,
  startRewrite,
} from "@/features/editor/extensions/rewrite";
import {
  boardsOf,
  type EditorBoard,
} from "@/features/editor/extensions/task-boards";
import { ExternalChangeBanner } from "@/features/editor/external-change-banner";
import { FormatBar } from "@/features/editor/format-bar";
import { loadNotePreview } from "@/features/editor/load-note-preview";
import { loadVaultImage } from "@/features/editor/load-vault-image";
import { NoteCheck } from "@/features/editor/note-check";
import { usePublishNoteCount } from "@/features/editor/note-count";
import { noteFinder } from "@/features/editor/note-finder";
import {
  NOTE_HEADING_EVENT,
  requestNoteHeading,
  takeNoteHeading,
  takeNoteLine,
} from "@/features/editor/note-heading-requests";
import { NoteOutline } from "@/features/editor/note-outline";
import { PassageNotes } from "@/features/editor/passage-notes-panel";
import { takeReview } from "@/features/editor/passage-review";
import { usePrivateMode } from "@/features/editor/private-mode";
import { QuietBar } from "@/features/editor/quiet-bar";
import { useQuietMode } from "@/features/editor/quiet-mode";
import { RecordingTarget } from "@/features/editor/recording-bar";
import { RewriteCard } from "@/features/editor/rewrite-card";
import { SelectionBar } from "@/features/editor/selection-bar";
import { SidePreview, useSidePreview } from "@/features/editor/side-preview";
import { TaskBoardCard } from "@/features/editor/task-board-card";
import { UnavailableDocumentDraft } from "@/features/editor/unavailable-document-draft";
import {
  type DocumentSaveStatus,
  useEditorDocument,
} from "@/features/editor/use-editor-document";
import { useSectionMoves } from "@/features/editor/use-section-moves";
import { countWritten } from "@/features/editor/word-goal";
import { type EmbedContext, noteEmbed } from "@/features/embeds/embed-view";
import { FactCardView } from "@/features/embeds/fact-card";
import { reactView } from "@/features/embeds/react-view";
import { exportNote } from "@/features/export/note-export";
import { isMarkdownPath } from "@/features/file-tree/file-names";
import {
  collectSupportedFilePaths,
  type FileTreeNode,
  type SupportedFileKind,
} from "@/features/file-tree/types";
import { FormulaEditor } from "@/features/formulas/formula-editor";
import { changeNote } from "@/features/library/change-note";
import {
  pdfPageLink,
  requestPdfPage,
} from "@/features/library/pdf-page-requests";
import { LiveListView } from "@/features/live-lists/live-list";
import { LockBar } from "@/features/locks/lock-bar";
import { useLock } from "@/features/locks/locks";
import { mediaTime, playFrom } from "@/features/media/media-time";
import { PictureStage } from "@/features/media/picture-stage";
import { ReadAloudTarget } from "@/features/read-aloud/read-aloud-target";
import { openVaultSearch, tagQuery } from "@/features/search/open-search";
import { useSettings } from "@/features/settings/settings-provider";
import { templateName, templatePaths } from "@/features/templates/template";
import {
  fillAsking,
  TemplateCanceled,
} from "@/features/templates/template-questions";
import { vaultKeys } from "@/features/vault/queries";
import { requestApp } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import type { FlushDocumentsDetail } from "@/lib/copper/events";
import type { SearchHit } from "@/lib/copper/search";
import { messageOf } from "@/lib/message-of";
import { fileStem } from "@/lib/paths";
import {
  DOCUMENT_WRITE_EVENT,
  MISSING_DOCUMENT_MESSAGE,
} from "../../../shared/document-save";
import { kindOfName } from "../../../shared/file-kinds";
import { findVaultFile, linkedFile } from "../../../shared/find-vault-file";
import { noteParagraphs, withBlockId } from "../../../shared/note-blocks";
import {
  loadFirstCandidate,
  noteImageCandidates,
} from "../../../shared/note-image-path";
import { fitsWikiLink } from "../../../shared/note-links";
import { findTodoLine } from "../../../shared/note-todos";
import {
  linkedPath,
  linkTarget,
  relativePath as relativeLink,
} from "../../../shared/vault-links";
import { reorderSections } from "./passage-notes";
import {
  SECTION_JUMP,
  showPassage,
  trackReader,
  useReadingLocation,
} from "./reading-location";

const Reader = lazy(() =>
  import("@/reader/reader").then((m) => ({ default: m.Reader })),
);
/** Asks the focused editor to rewrite its selection with AI. */
export const REWRITE_SELECTION_EVENT = "copper:rewrite-selection";
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif)$/i;

export function CopperEditor({
  vaultId,
  path,
  livePreviewEnabled: livePreview = true,
  fileKind = "markdown",
  reading,
  onEdit,
  onLink,
  onSaveStatus,
  onInteraction,
  onReady,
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
  /** Called once the text can be changed. */
  onReady?: (view: EditorView) => void;
  /** Only the focused editor of a split answers in-file search. */
  focused?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [picture, setPicture] = useState<string>();
  const viewRef = useRef<EditorView | null>(null);
  const [view, setView] = useState<EditorView | null>(null);
  const [annotations, setAnnotations] = useState<"add" | "list" | null>(null);
  const [rewrite, setRewrite] = useState<Rewrite | null>(null);
  const [boards, setBoards] = useState<readonly EditorBoard[]>([]);
  const quiet = useQuietMode();
  const settings = useSettings();
  const document = useEditorDocument(vaultId, path, onSaveStatus);
  const queryClient = useQueryClient();
  const current = useRef({
    document,
    settings,
    onInteraction,
    focused,
    onLink,
    onReady,
    locked: false,
  });
  const locked = useLock(vaultId, path) !== undefined;
  current.current = {
    document,
    settings,
    onInteraction,
    focused,
    onLink,
    onReady,
    locked,
  };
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
      setCopperEditorReadOnly(
        view,
        detail.locked ||
          current.current.locked ||
          Boolean(current.current.document.encoding),
      );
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

  function loadImage(ref: string, note = path) {
    return loadNoteImage(vaultId, note, ref, () =>
      collectSupportedFilePaths(
        queryClient.getQueryData<FileTreeNode>(vaultKeys.tree(vaultId)),
      ),
    );
  }

  function onPicture(action: PictureAction, url: string) {
    void (async () => {
      const external = /^https:/i.test(url) ? url : undefined;
      if (action === "view" || action === "copy") {
        const source = external ?? (await loadImage(url));
        if (action === "view") {
          setPicture(source);
          return;
        }
        const image = new Image();
        image.src = source;
        await image.decode();
        const { copyPicture } = await import("@/reader/blocks");
        await copyPicture(image);
        if (!external) URL.revokeObjectURL(source);
        showNotice({ text: "Copied the picture." });
        return;
      }
      const files = collectSupportedFilePaths(
        queryClient.getQueryData<FileTreeNode>(vaultKeys.tree(vaultId)),
      );
      const file = findVaultFile(files, path, linkedPath(url.split(/[?#]/)[0]));
      if (!file) throw new Error("This picture is not in the Vault.");
      if (action === "folder") await copper.files.showInFolder(vaultId, file);
      else await copper.files.openInApp(vaultId, file);
    })().catch((cause: unknown) => showNotice({ text: messageOf(cause) }));
  }

  /** The note a wiki link leads to. */
  async function wikiTarget(target: string) {
    const find = noteFinder(
      queryClient.getQueryData<FileTreeNode>(vaultKeys.tree(vaultId)),
      queryClient.getQueryData<SearchHit[]>(vaultKeys.notes(vaultId, "all")),
    );
    return (
      find(target) ??
      (await copper.search.notePathByTitle(
        vaultId,
        target.split("#")[0]?.trim() ?? target,
      ))
    );
  }

  /** The file that a wiki link leads to, when it is not a note. */
  async function wikiFile(from: string, name: string) {
    if ((kindOfName(name) ?? "markdown") === "markdown") return undefined;
    const tree = await queryClient.ensureQueryData<FileTreeNode>({
      queryKey: vaultKeys.tree(vaultId),
      queryFn: () => copper.files.tree(vaultId),
    });
    return linkedFile(collectSupportedFilePaths(tree), from, name);
  }

  /** Waits for note lists that are being read again, to know new notes. */
  async function embeddedNote(target: string) {
    await Promise.resolve();
    await Promise.all(
      [vaultKeys.tree(vaultId), vaultKeys.notes(vaultId, "all")].map(
        (queryKey) => {
          const query = queryClient.getQueryCache().find({ queryKey });
          return query?.state.fetchStatus === "fetching"
            ? query.promise?.catch(() => undefined)
            : undefined;
        },
      ),
    );
    return wikiTarget(target);
  }

  function openAt(target: string, part: string) {
    const seconds = mediaTime(`${target}#${part}`);
    if (seconds !== null && playFrom(vaultId, target, seconds)) return;
    const page = pdfPageLink(`${target}#${part}`)?.page;
    if (page) requestPdfPage({ vaultId, path: target, page });
    else if (part) requestNoteHeading(vaultId, target, part);
    if (target !== path) current.current.onLink?.(target);
  }

  function embed(
    target: string,
    resized?: () => void,
    kind: EmbedKind = "embed",
  ) {
    if (kind === "query")
      return reactView(
        queryClient,
        <LiveListView
          vaultId={vaultId}
          path={path}
          source={target}
          onOpen={(note) => current.current.onLink?.(note)}
        />,
        resized,
      );
    if (kind === "card")
      return reactView(
        queryClient,
        <FactCardView
          vaultId={vaultId}
          path={path}
          source={target}
          resolve={embeddedNote}
          image={(note, ref) => loadImage(ref, note)}
          onOpen={(note) => current.current.onLink?.(note)}
        />,
        resized,
      );
    return noteEmbed(target, embedContext(resized));
  }
  const embedContext = (resized?: () => void): EmbedContext => ({
    vaultId,
    path,
    client: queryClient,
    resolve: embeddedNote,
    file: wikiFile,
    open: openAt,
    image: (note, ref) => loadImage(ref, note),
    resized,
  });

  /** Cmd/Ctrl+click in the editor, matching reading mode's link behavior. */
  async function openEditorLink(link: EditorLink) {
    if (link.kind === "url") {
      await window.copperDesktop?.openExternal?.(link.target);
      return;
    }
    if (link.kind === "tag") {
      openVaultSearch(tagQuery(link.target));
      return;
    }
    if (link.kind === "wiki") {
      const [name = "", ...rest] = link.target.split("#");
      const heading = rest.join("#").trim();
      if (!name.trim()) {
        if (heading) requestNoteHeading(vaultId, path, heading);
        return;
      }
      const file = await wikiFile(path, name.trim());
      if (file) {
        openAt(file, heading);
        return;
      }
      const target = await wikiTarget(link.target);
      if (!target) {
        showNotice({
          text: `There is no note named “${name.trim()}”.`,
          action: {
            label: "Create it",
            run: () => requestApp("new-note", { title: name.trim() }),
          },
        });
        return;
      }
      if (heading) requestNoteHeading(vaultId, target, heading);
      current.current.onLink?.(target);
      return;
    }
    const target = relativePath(path, link.target);
    const seconds = mediaTime(link.target);
    if (seconds !== null && playFrom(vaultId, target, seconds)) return;
    const page = pdfPageLink(link.target);
    if (page) requestPdfPage({ vaultId, path: target, page: page.page });
    const fragment = link.target.split("#")[1];
    if (fragment && isMarkdownPath(target))
      requestNoteHeading(vaultId, target, decodeFragment(fragment));
    current.current.onLink?.(target);
  }

  async function previewEditorLink(link: EditorLink) {
    if (link.kind === "tag") return null;
    const [name = "", ...rest] = link.target.split("#");
    const target =
      link.kind === "path"
        ? relativePath(path, link.target)
        : name.trim() && (await wikiTarget(link.target));
    if (!target || target === path || !isMarkdownPath(target)) return null;
    return loadNotePreview(vaultId, target, decodeFragment(rest.join("#")));
  }

  function templates() {
    const folder = current.current.settings.templatesFolder;
    const tree = queryClient.getQueryData<FileTreeNode>(
      vaultKeys.tree(vaultId),
    );
    return templatePaths(collectSupportedFilePaths(tree), folder)
      .filter((template) => template !== path)
      .map((template) => ({
        name: templateName(template, folder),
        load: async () => (await copper.files.read(vaultId, template))[0],
        fill: (text: string) => fillAsking(text, fileStem(path)),
      }));
  }
  const templatesRef = useRef(templates);
  templatesRef.current = templates;

  async function copyHeadingLink({ text, id }: NoteHeading) {
    if (!id) return;
    try {
      const name = path.replace(/\.md$/i, "");
      // The index disambiguates note names. Only the live editor knows the occurrence.
      const found = await copper.search.suggestLinks(
        vaultId,
        `${name}#${text}`,
        "",
      );
      const indexed = found.find(
        (item) => item.path === path && item.heading === text,
      );
      const target = indexed?.link?.split("#")[0] || name;
      const link = fitsWikiLink(target) ? `${target}#${id}` : null;
      await navigator.clipboard.writeText(
        suggestedLink({ path, title: fileStem(path), heading: id, link }, ""),
      );
      showNotice({ text: "Link to this heading copied." });
    } catch (cause) {
      showNotice({ text: `Couldn’t copy the link: ${messageOf(cause)}` });
    }
  }

  async function makeIssue(text: string) {
    try {
      const line = text.split("\n")[0] ?? "";
      const title = line
        .replace(
          /^\s*(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)/,
          "",
        )
        .trim()
        .slice(0, 100);
      if (!title) return false;
      await copper.tasks.createIssue(vaultId, {
        title,
        ...(text.trim() === line.trim() ? {} : { body: text }),
      });
      await queryClient.invalidateQueries({
        queryKey: ["vault", vaultId, "tasks"],
      });
      showNotice({ text: `Issue created: ${title}` });
      return true;
    } catch (cause) {
      showNotice({ text: `Couldn’t create the issue: ${messageOf(cause)}` });
      return false;
    }
  }

  useEffect(() => {
    if (view) current.current.onReady?.(view);
  }, [view]);

  useReadingLocation(view, vaultId, path, !!reading);
  usePublishNoteCount(
    view,
    focused && !reading && fileKind === "markdown",
    settings.wordGoal > 0
      ? (words) => countWritten(vaultId, path, words)
      : undefined,
  );
  useEffect(() => {
    if (!view || !focused || !takeReview(vaultId, path)) return;
    if (reading) onEdit?.();
    setAnnotations("list");
  }, [view, focused, reading, vaultId, path, onEdit]);
  const sidePreview = useSidePreview();
  const sideBySide =
    sidePreview && !reading && !quiet.on && fileKind === "markdown";
  // The result is beside the text, so the text shows its Markdown.
  const livePreviewEnabled = livePreview && !sideBySide;
  const sectionDialog = useSectionMoves({
    vaultId,
    path,
    view: focused && !reading && fileKind === "markdown" ? view : null,
    onOpen: onLink,
  });
  const quietHere = quiet.on && focused && !reading && fileKind === "markdown";
  useEffect(() => {
    if (!view) return;
    if (!quietHere) return;
    setCopperEditorQuiet(view, quiet.dim);
    // The menu or palette that turned it on gives focus back first.
    const timer = window.setTimeout(() => view.focus());
    return () => {
      window.clearTimeout(timer);
      if (view.dom.isConnected) setCopperEditorQuiet(view, null);
    };
  }, [view, quietHere, quiet.dim]);

  useEffect(() => {
    if (!view || reading) return;
    let mounted = false;
    const show = () => {
      const beforeJump = () => {
        if (mounted)
          window.dispatchEvent(
            new CustomEvent(SECTION_JUMP, { detail: { vault: vaultId, path } }),
          );
      };
      const name = takeNoteHeading(vaultId, path);
      if (name?.startsWith("^")) {
        const body = view.state.doc.toString();
        const block = noteParagraphs(body).find(
          ({ id }) => id === name.slice(1),
        );
        if (block) {
          beforeJump();
          goToHeading(view, view.state.doc.line(block.from + 1).from);
        }
        return;
      }
      const heading = name && findHeading(view.state, name);
      if (heading) {
        beforeJump();
        goToHeading(view, heading.from);
      }
      const line = takeNoteLine(vaultId, path);
      if (line?.partial) {
        showPassage(view, line.raw, line.line, beforeJump, line.column);
        return;
      }
      const at = line
        ? findTodoLine(view.state.doc.toJSON(), line.line, line.raw)
        : -1;
      if (at >= 0) goToHeading(view, view.state.doc.line(at + 1).from);
    };
    show();
    mounted = true;
    window.addEventListener(NOTE_HEADING_EVENT, show);
    return () => window.removeEventListener(NOTE_HEADING_EVENT, show);
  }, [view, reading, vaultId, path]);

  useEffect(() => {
    const onRewrite = () => {
      if (view && focused && !reading) startRewrite(view);
    };
    window.addEventListener(REWRITE_SELECTION_EVENT, onRewrite);
    return () => window.removeEventListener(REWRITE_SELECTION_EVENT, onRewrite);
  }, [view, focused, reading]);

  // The editor is created once; the ref keeps the latest link handler.
  const openLinkRef = useRef(openEditorLink);
  openLinkRef.current = openEditorLink;
  const loadImageRef = useRef(loadImage);
  loadImageRef.current = loadImage;
  const embedRef = useRef(embed);
  embedRef.current = embed;
  const previewLinkRef = useRef(previewEditorLink);
  previewLinkRef.current = previewEditorLink;

  // The editor stays under the reading view, where nobody can stop a sound.
  useEffect(() => {
    if (!reading) return;
    for (const player of hostRef.current?.querySelectorAll<HTMLMediaElement>(
      "audio, video",
    ) ?? [])
      player.pause();
  }, [reading]);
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
      notePlace: foldPlace(vaultId, path),
      vim: current.current.settings.vimKeys,
      mode: fileKind === "markdown" ? "markdown" : "source",
      livePreviewEnabled: fileKind === "markdown" && livePreviewEnabled,
      wrapping: settings.wrapping,
      calculate: current.current.settings.calculations,
      spellCheck: current.current.settings.spellCheck,
      loadImage: (imagePath) => loadImageRef.current(imagePath),
      // Only the main window can ask AI.
      askFormula: window.copperDesktop?.note
        ? undefined
        : async (question, above) =>
            (
              await copper.assistant.run({
                vaultId,
                origin: [path],
                requestId: crypto.randomUUID(),
                task: "formula",
                instruction: question,
                sources: [
                  { title: "Calculation", path: "", text: above || "-" },
                ],
              })
            ).text,
      embed: (target, resized, kind) => embedRef.current(target, resized, kind),
      onDocChanged: (contents) => {
        current.current.onInteraction?.();
        current.current.document.changed(contents);
      },
      onPasteImages: (images) => {
        void (async () => {
          for (const image of images) {
            const saved = await savePicture(
              vaultId,
              current.current.settings,
              path,
              image,
            );
            await waitForDocumentWrite(vaultId, path);
            if (viewRef.current !== view) return;
            view.dispatch(
              view.state.replaceSelection(`![](${linkTarget(saved)})`),
              { userEvent: "input.paste", scrollIntoView: true },
            );
          }
        })().catch((cause: unknown) =>
          showNotice({
            text: `Couldn’t paste the image: ${messageOf(cause)}`,
          }),
        );
      },
      onRewrite: setRewrite,
      onBoards: setBoards,
      completions: {
        path,
        suggestLinks: (text) => copper.search.suggestLinks(vaultId, text, path),
        paragraphs: {
          suggest: (text) =>
            copper.search.suggestParagraphs(vaultId, text, path),
          name: async (paragraph) => {
            let id = "";
            await changeNote(
              queryClient,
              vaultId,
              paragraph.path,
              (contents) => {
                const named = withBlockId(contents, paragraph);
                id = named.id;
                return named.contents;
              },
            );
            return id;
          },
        },
        templates: () => templatesRef.current(),
        onError: (cause) => {
          if (!(cause instanceof TemplateCanceled))
            showNotice({ text: messageOf(cause) });
        },
      },
      onPreviewLink: (link) => previewLinkRef.current(link),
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
                    attachmentPlace(
                      current.current.settings.attachmentFolder,
                      path,
                    ),
                  );
                  await waitForDocumentWrite(vaultId, path);
                  if (viewRef.current !== view) return;
                  const name = relative.split("/").at(-1) ?? relative;
                  const kind = kindOfName(relative);
                  const insert = IMAGE_EXT.test(relative)
                    ? `![${name}](${linkTarget(relative)})`
                    : kind === "audio" || kind === "video"
                      ? `![[${relative}]]`
                      : `[${name}](${linkTarget(relativeLink(path, relative))})`;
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
    setView(view);
    setBoards(boardsOf(view.state));
    setCopperEditorReadOnly(
      view,
      Boolean(payload[1].encoding) ||
        current.current.locked ||
        isDocumentWriteLocked(vaultId, path),
    );
  }, [
    document.query.data,
    document.draft,
    document.initialReadFailed,
    document.initializing,
    document.missing,
    fileKind,
    livePreviewEnabled,
    path,
    queryClient,
    scheduleSave,
    settings.wrapping,
    vaultId,
  ]);

  useEffect(() => {
    if (view)
      setCopperEditorReadOnly(
        view,
        Boolean(document.encoding) ||
          locked ||
          isDocumentWriteLocked(vaultId, path),
      );
  }, [view, document.encoding, locked, vaultId, path]);

  useLayoutEffect(() => {
    if (!document.missing) return;
    viewRef.current?.destroy();
    viewRef.current = null;
    setView(null);
    setRewrite(null);
    setBoards([]);
  }, [document.missing]);

  useLayoutEffect(() => {
    if (viewRef.current)
      reconfigureCopperEditor(
        viewRef.current,
        livePreviewEnabled,
        settings.wrapping,
      );
  }, [livePreviewEnabled, settings.wrapping]);

  useEffect(() => {
    if (viewRef.current)
      setCopperEditorCalculations(viewRef.current, settings.calculations);
  }, [settings.calculations]);
  useEffect(() => {
    if (viewRef.current)
      setCopperEditorSpellCheck(viewRef.current, settings.spellCheck);
  }, [settings.spellCheck]);
  const privately = usePrivateMode();
  useEffect(() => {
    if (view) setCopperEditorPrivate(view, privately);
  }, [view, privately]);
  useEffect(() => {
    if (view) setCopperEditorVim(view, settings.vimKeys);
  }, [view, settings.vimKeys]);
  useEffect(() => {
    if (view && focused && !reading && fileKind === "markdown")
      return followEditorCommands(() => view);
  }, [view, focused, reading, fileKind]);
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
  const host = (
    <div
      style={reading ? { display: "none" } : undefined}
      ref={hostRef}
      className="copper-editor-host"
      data-testid="copper-editor"
    />
  );
  return (
    <div
      className="copper-editor-document"
      data-side-preview={sideBySide || undefined}
    >
      <LockBar
        vaultId={vaultId}
        path={path}
        what={fileKind === "markdown" ? "note" : "file"}
      />
      <ExternalChangeBanner
        visible={document.conflict}
        onReload={document.reload}
        onKeep={document.keep}
      />
      {document.encoding ? (
        <EncodingBanner
          encoding={document.encoding}
          onPick={document.readAs}
          onConvert={document.convertToUtf8}
        />
      ) : null}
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
            track={(scroll, reveal, source) =>
              trackReader(vaultId, path, scroll, reveal, source)
            }
            beforeJump={() =>
              window.dispatchEvent(
                new CustomEvent(SECTION_JUMP, {
                  detail: { vault: vaultId, path },
                }),
              )
            }
            identity={`${vaultId}:${path}`}
            name={path.split("/").at(-1) ?? path}
            source={document.draft()?.contents ?? document.query.data[0]}
            edit={onEdit}
            exportDocument={async (format) =>
              (await exportNote(vaultId, path, format)) === "saved"
                ? `${format === "pdf" ? "PDF" : "HTML"} export saved`
                : "Export canceled"
            }
            reorder={(text, swap) => {
              const view = viewRef.current;
              if (!view || view.state.readOnly || document.conflict)
                return window.alert(
                  "Resolve pending changes before moving sections.",
                );
              reorderSections(view, text, swap);
            }}
            image={(ref) => loadImage(ref)}
            embed={(target, kind) => embed(target, undefined, kind)}
            tag={(tag) => openVaultSearch(tagQuery(tag))}
            wiki={(target) =>
              void openEditorLink({ kind: "wiki", target }).catch((cause) =>
                showNotice({ text: messageOf(cause) }),
              )
            }
            link={(ref) => {
              try {
                const target = relativePath(path, ref);
                const seconds = mediaTime(ref);
                if (seconds !== null && playFrom(vaultId, target, seconds))
                  return;
                // `paper.pdf#page=3` opens the reader at that page.
                const page = pdfPageLink(ref);
                if (page)
                  requestPdfPage({ vaultId, path: target, page: page.page });
                const anchor = ref.split("#")[1];
                if (anchor && isMarkdownPath(target))
                  requestNoteHeading(vaultId, target, decodeFragment(anchor));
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
      {fileKind === "markdown" ? (
        <EditorContextMenu
          view={() => viewRef.current}
          path={path}
          onLinkToHeading={(heading) => void copyHeadingLink(heading)}
          onAnnotations={(add) => setAnnotations(add ? "add" : "list")}
          onMakeTask={(text) => void makeIssue(text)}
          onPicture={onPicture}
        >
          {host}
        </EditorContextMenu>
      ) : (
        host
      )}
      {sectionDialog}
      {view && fileKind === "markdown" ? (
        <ReadAloudTarget
          vaultId={vaultId}
          path={path}
          view={view}
          reading={Boolean(reading)}
          focused={focused}
        />
      ) : null}
      {view && sideBySide ? (
        <SidePreview
          view={view}
          context={embedContext()}
          properties={propertiesLength}
        />
      ) : null}
      {view && !reading && fileKind === "markdown" ? (
        <>
          {focused ? <FormulaEditor view={view} /> : null}
          <RecordingTarget
            vaultId={vaultId}
            path={path}
            view={view}
            focused={focused}
          />
          {focused ? (
            <NoteCheck
              view={view}
              vaultId={vaultId}
              path={path}
              findNote={wikiTarget}
            />
          ) : null}
          {focused ? (
            <CutsPanel view={view} vaultId={vaultId} path={path} />
          ) : null}
        </>
      ) : null}
      {view &&
      !reading &&
      !quietHere &&
      !sideBySide &&
      fileKind === "markdown" ? (
        <NoteOutline
          view={view}
          vaultId={vaultId}
          path={path}
          onOpen={onLink}
        />
      ) : null}
      {view &&
      settings.formatBar &&
      focused &&
      !reading &&
      !quietHere &&
      !locked &&
      fileKind === "markdown" ? (
        <FormatBar view={view} />
      ) : null}
      {view &&
      settings.selectionBar &&
      focused &&
      !reading &&
      !locked &&
      fileKind === "markdown" ? (
        <SelectionBar view={view} />
      ) : null}
      {picture
        ? createPortal(
            <div
              className="copper-picture-overlay"
              role="dialog"
              aria-label="Picture"
            >
              <PictureStage
                url={picture}
                label="Picture from the note"
                onClose={() => {
                  if (picture.startsWith("blob:")) URL.revokeObjectURL(picture);
                  setPicture(undefined);
                  viewRef.current?.focus();
                }}
              />
            </div>,
            window.document.body,
          )
        : null}
      {view && quietHere ? <QuietBar view={view} /> : null}
      {view
        ? boards.map((board) => (
            <TaskBoardCard
              key={boardKey(board.container)}
              view={view}
              board={board}
            />
          ))
        : null}
      {view && fileKind === "markdown" ? (
        <PassageNotes
          key={JSON.stringify([vaultId, path])}
          vaultId={vaultId}
          path={path}
          view={view}
          mode={annotations}
          openNote={onLink}
          close={() => setAnnotations(null)}
          list={() => setAnnotations("list")}
          conflict={document.conflict}
          makeIssue={makeIssue}
        />
      ) : null}
      {view && rewrite ? (
        <RewriteCard
          key={rewrite.original}
          view={view}
          rewrite={rewrite}
          title={fileStem(path)}
          vaultId={vaultId}
          path={path}
        />
      ) : null}
    </div>
  );
}

const propertiesLength = (text: string) =>
  /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(text)?.[0].length ?? 0;

const boardKeys = new WeakMap<HTMLElement, number>();
let lastBoardKey = 0;
/** A board keeps its key while the note around it changes. */
function boardKey(container: HTMLElement) {
  const key = boardKeys.get(container) ?? ++lastBoardKey;
  boardKeys.set(container, key);
  return key;
}

function decodeFragment(fragment: string) {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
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

/**
 * Load an image a note refers to, from the note's folder or the Vault root. A
 * name without a folder can also be an image anywhere in the Vault.
 */
async function loadNoteImage(
  vaultId: string,
  notePath: string,
  ref: string,
  files: () => readonly string[],
) {
  const candidates = noteImageCandidates(notePath, ref);
  const name = candidates.at(-1);
  if (name && !name.includes("/") && !/^\.{0,2}\//.test(ref)) {
    const wanted = name.toLowerCase();
    const found = files()
      .filter((path) => path.split("/").at(-1)?.toLowerCase() === wanted)
      .sort((a, b) => a.length - b.length)[0];
    if (found && !candidates.includes(found)) candidates.push(found);
  }
  const image = await loadFirstCandidate(candidates, (candidate) =>
    loadVaultImage(vaultId, candidate),
  );
  return image.url;
}
