import { useQueryClient } from "@tanstack/react-query";
import {
  type Dispatch,
  useCallback,
  useEffect,
  useEffectEvent,
  useState,
} from "react";
import { showNotice } from "@/components/shell/notice";
import { useFilePlaceActions } from "@/components/shell/use-file-place-actions";
import { renameAssistantPath } from "@/features/assistant/assistant-store";
import { createDiagramBoard } from "@/features/boards/create-diagram-board";
import {
  type DrawingKind,
  emptyDrawing,
  uniqueDrawingPath,
} from "@/features/boards/drawing-files";
import { dailyNoteStart, dailyPathOf } from "@/features/daily-week/daily-note";
import { moveDelimiters } from "@/features/data-files/csv-delimiter";
import { moveFolds } from "@/features/editor/extensions/lasting-folds";
import { NOTE_MOVED_EVENT, type NoteMoved } from "@/features/editor/note-moved";
import {
  renamePassages,
  trashWithPassages,
} from "@/features/editor/passage-review";
import { updatePreviewPath } from "@/features/editor/preview-path";
import {
  captureLocation,
  type Location,
  restoreLocation,
  SECTION_JUMP,
} from "@/features/editor/reading-location";
import { moveRecording } from "@/features/editor/recording";
import { useFileNameDialog } from "@/features/file-tree/file-name-dialog";
import {
  childPath,
  isMarkdownPath,
  renamedPath,
  UNTITLED_NOTE,
} from "@/features/file-tree/file-names";
import {
  collectSupportedFilePaths,
  type FileTreeNode,
} from "@/features/file-tree/types";
import { journalNotePath } from "@/features/journal/journal-notes";
import { companionNote } from "@/features/library/companion-note";
import { renameSavedPages } from "@/features/library/pdf-last-page";
import { renameReadingPlaces } from "@/features/library/reading-place";
import { moveTranscribing } from "@/features/media/transcribe";
import { useSettings } from "@/features/settings/settings-provider";
import type {
  SessionAction,
  SessionState,
} from "@/features/tabs/session-reducer";
import { newNoteText, withTitle } from "@/features/templates/folder-template";
import {
  fillAsking,
  TemplateCanceled,
} from "@/features/templates/template-questions";
import { refreshAfterRename, vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import type { RenameResult } from "@/lib/copper/files";
import {
  indexMovedFile,
  indexSavedFile,
  rescanAfterMove,
} from "@/lib/copper/index-saved";
import type { SearchHit } from "@/lib/copper/search";
import { fileName, fileStem } from "@/lib/paths";
import { dayOfNote, neighborDay } from "../../../shared/daily-note";
import { outlineDiagram } from "../../../shared/diagram";
import { leftLocked } from "../../../shared/locks";
import type { PropertyScalar } from "../../../shared/moved-value";
import { NOTE_MOVED_CHANNEL } from "../../../shared/note-window";
import { propertyTags } from "../../../shared/tags";
import type { WebClipResult } from "../../../shared/web-clip";

const UNCHECKED =
  "Copper couldn’t check the links in other notes, so some may still use the old name.";

export function useNoteWorkspaceActions({
  vaultId,
  session,
  nav,
  folder,
  notes,
  activeIsMarkdown,
  activateNotes,
  updateSession,
  onPathRenamed,
}: {
  vaultId?: string;
  session: SessionState;
  nav: string;
  folder: string;
  notes: SearchHit[];
  activeIsMarkdown: boolean;
  activateNotes: () => void;
  updateSession: Dispatch<SessionAction>;
  /** Follows a renamed file or folder in state kept outside the session. */
  onPathRenamed?: (from: string, to: string) => void;
}) {
  const queryClient = useQueryClient();
  const settings = useSettings();
  const { requestName, nameDialog, reviewRename } = useFileNameDialog();
  const [history, setHistory] = useState<Location[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  function remember() {
    const current = history[historyIndex];
    if (!current || !vaultId) return history;
    const next = history.slice();
    next[historyIndex] = captureLocation(vaultId, current.path);
    return next;
  }
  function recordHistory(path: string, fromHistory = false, section = false) {
    if (fromHistory || (!section && history[historyIndex]?.path === path))
      return;
    const next = remember().slice(0, historyIndex + 1);
    setHistoryIndex(next.length);
    setHistory([...next, { path }]);
  }
  // Pane focus and side previews can change the active note without opening a tab.
  const rememberFocus = useEffectEvent((path: string) => recordHistory(path));
  useEffect(() => {
    if (session.activePath) rememberFocus(session.activePath);
  }, [session.activePath]);
  const sectionJump = useEffectEvent((e: Event) => {
    const detail = (e as CustomEvent<{ vault: string; path: string }>).detail;
    if (detail.vault === vaultId && session.activePath === detail.path)
      recordHistory(detail.path, false, true);
  });
  useEffect(() => {
    const jump = (e: Event) => sectionJump(e);
    window.addEventListener(SECTION_JUMP, jump);
    return () => window.removeEventListener(SECTION_JUMP, jump);
  }, []);
  function activateTab(path: string) {
    recordHistory(path);
    updateSession({ type: "activate", path });
  }

  function openPreview(path: string, fromHistory = false) {
    activateNotes();
    updateSession({ type: "open-preview", path });
    recordHistory(path, fromHistory);
  }

  function openPinned(path: string, fromHistory = false) {
    activateNotes();
    updateSession({ type: "open-pinned", path });
    recordHistory(path, fromHistory);
  }

  function pinActive() {
    if (session.activePath)
      updateSession({ type: "pin", path: session.activePath });
  }

  function goHistory(delta: number) {
    const nextIndex = historyIndex + delta;
    const target = history[nextIndex];
    if (!target) return;
    setHistory(remember());
    if (vaultId) restoreLocation(vaultId, target);
    const path = target.path;
    setHistoryIndex(nextIndex);
    openPreview(path, true);
  }

  const restoreHistory = useCallback((path?: string) => {
    setHistory(path ? [{ path }] : []);
    setHistoryIndex(path ? 0 : -1);
  }, []);

  function renameSessionPaths(from: string, to: string, withMarks = true) {
    const rename = (path: string) =>
      path === from || path.startsWith(`${from}/`)
        ? `${to}${path.slice(from.length)}`
        : path;
    updateSession({ type: "rename", from, to });
    setHistory((current) =>
      current.map((item) => ({ ...item, path: rename(item.path) })),
    );
    renameAssistantPath(from, to);
    let warning = "";
    if (vaultId) {
      moveRecording(vaultId, from, to);
      moveTranscribing(vaultId, from, to);
      moveFolds(vaultId, from, to);
      moveDelimiters(vaultId, from, to);
      updatePreviewPath({ vaultId, from, to });
      renameSavedPages(vaultId, from, to);
      renameReadingPlaces(vaultId, from, to);
      try {
        if (withMarks) warning = renamePassages(vaultId, from, to);
      } catch {
        warning = "Couldn’t access local annotations. Check device storage.";
      }
    }
    onPathRenamed?.(from, to);
    return warning;
  }

  const followMoved = useEffectEvent((event: Event) => {
    const { detail } = event as CustomEvent<NoteMoved>;
    if (detail.vaultId !== vaultId) return;
    // Says that the comments of the note are moved too.
    event.preventDefault();
    const warning = renameSessionPaths(detail.from, detail.to);
    if (warning) showNotice({ text: warning });
  });
  useEffect(() => {
    const listener = (event: Event) => followMoved(event);
    window.addEventListener(NOTE_MOVED_EVENT, listener);
    return () => window.removeEventListener(NOTE_MOVED_EVENT, listener);
  }, []);
  const followNoteWindow = useEffectEvent((moved: NoteMoved) => {
    if (moved.vaultId === vaultId)
      renameSessionPaths(moved.from, moved.to, false);
  });
  useEffect(
    () =>
      window.copperDesktop?.on?.(NOTE_MOVED_CHANNEL, (payload) =>
        followNoteWindow(payload as NoteMoved),
      ),
    [],
  );

  function removeSessionPaths(path: string) {
    if (vaultId) updatePreviewPath({ vaultId, from: path });
    updateSession({ type: "remove", path });
    setHistory((current) => {
      const next = current.filter(
        ({ path: item }) => item !== path && !item.startsWith(`${path}/`),
      );
      setHistoryIndex((index) => Math.min(index, next.length - 1));
      return next;
    });
  }

  useFilePlaceActions({
    vaultId,
    requestName,
    onRenamed: renameSessionPaths,
    onRemoved: removeSessionPaths,
    onOpen: (path) => openPinned(path),
  });

  async function refreshVaultData() {
    if (vaultId)
      await queryClient.invalidateQueries({ queryKey: ["vault", vaultId] });
  }

  async function flushActiveDocument() {
    if (vaultId) await flushOpenDocuments(vaultId);
  }

  async function trashActiveFile(path = session.activePath) {
    if (!vaultId || !path) return;
    if (!window.confirm(`Move “${fileName(path)}” to the system Trash?`))
      return;
    try {
      await flushActiveDocument();
      const warning = await trashWithPassages(vaultId, path);
      if (warning) showNotice({ text: `Moved to Trash. ${warning}` });
      await indexMovedFile(vaultId, path);
      queryClient.removeQueries({ queryKey: ["file", vaultId, path] });
      removeSessionPaths(path);
      await refreshVaultData();
    } catch (error) {
      window.alert(operationError("Couldn’t move the file to Trash", error));
    }
  }

  async function renameFileTo(path: string, name: string, title = false) {
    if (!vaultId) return;
    await moveFile(path, renamedPath(path, name, { title }));
  }

  async function moveFile(path: string, nextPath: string) {
    if (!vaultId || path === nextPath) return;
    await flushActiveDocument();
    const review = await reviewRename(vaultId, path, nextPath);
    if (review === null) return;
    const result = await copper.files.rename(vaultId, path, nextPath, {
      review,
    });
    await indexMovedFile(
      vaultId,
      path,
      isMarkdownPath(nextPath) ? nextPath : undefined,
    );
    queryClient.removeQueries({ queryKey: ["file", vaultId, path] });
    const warning = renameSessionPaths(path, nextPath);
    await refreshVaultData();
    await refreshAfterRename(queryClient, vaultId, path);
    reportLinks(path, nextPath, result, warning);
  }

  /** Says when a rename changed other notes, and offers to take it back. */
  function reportLinks(
    from: string,
    to: string,
    result: RenameResult,
    warning = "",
  ) {
    const { updated, failed, unchecked, locked = [] } = result;
    const token = result.undo;
    if (
      !updated.length &&
      !failed &&
      !unchecked &&
      !token &&
      !warning &&
      !locked.length
    )
      return;
    const count = (notes: number) =>
      `${notes} ${notes === 1 ? "note" : "notes"}`;
    showNotice({
      text: [
        `Renamed to “${fileName(to)}”.`,
        updated.length ? `Updated links in ${count(updated.length)}.` : "",
        failed ? `Couldn’t update ${count(failed)}.` : "",
        leftLocked(locked),
        unchecked ? UNCHECKED : "",
        warning,
      ]
        .filter(Boolean)
        .join(" "),
      action: token
        ? { label: "Undo", run: () => void undoRename(from, to, token) }
        : undefined,
    });
  }

  /** Renames back, which also points the links back. */
  async function undoRename(from: string, to: string, token: string) {
    if (!vaultId) return;
    try {
      await flushActiveDocument();
      const {
        unchecked,
        failed,
        locked = [],
      } = await copper.files.rename(vaultId, to, from, { undo: token });
      queryClient.removeQueries({ queryKey: ["file", vaultId, to] });
      const warning = renameSessionPaths(to, from);
      const searchWarning = await rescanAfterMove(vaultId);
      await refreshVaultData();
      await refreshAfterRename(queryClient, vaultId, to);
      showNotice({
        text: [
          `Renamed back to “${fileName(from)}”.${failed ? ` Couldn’t restore links in ${failed} notes.` : ""}${unchecked ? ` ${UNCHECKED}` : ""}`,
          leftLocked(locked),
          warning,
          searchWarning,
        ]
          .filter(Boolean)
          .join(" "),
      });
    } catch (error) {
      window.alert(operationError("Couldn’t undo the rename", error));
    }
  }

  function renameActiveFile(
    path = session.activePath,
    onReturnFocus?: () => void,
  ) {
    if (!vaultId || !path) return;
    requestName({
      title: "Rename file",
      label: "File name",
      initialValue: fileName(path),
      submitLabel: "Rename",
      onSubmit: (name) => renameFileTo(path, name),
      onReturnFocus,
    });
  }

  async function moveActiveArchive(
    restore: boolean,
    path = session.activePath,
  ) {
    if (
      !vaultId ||
      !path ||
      !(path === session.activePath ? activeIsMarkdown : isMarkdownPath(path))
    )
      return;
    try {
      await flushActiveDocument();
      const nextPath = restore
        ? await copper.files.restore(vaultId, path)
        : await copper.files.archive(vaultId, path);
      await indexMovedFile(vaultId, path, nextPath);
      queryClient.removeQueries({ queryKey: ["file", vaultId, path] });
      const warning = renameSessionPaths(path, nextPath);
      if (warning) showNotice({ text: warning });
      await refreshVaultData();
    } catch (error) {
      window.alert(
        operationError(
          restore ? "Couldn’t restore the note" : "Couldn’t archive the note",
          error,
        ),
      );
    }
  }

  /** Tags and other properties join those of the folder's template. */
  async function createNote(
    targetFolderOverride?: string,
    properties: Record<string, PropertyScalar> = {},
    tag?: string,
  ) {
    if (!vaultId) return;
    const existing = new Set(notes.map((note) => note.path));
    const targetFolder =
      targetFolderOverride ?? (nav === "folder" ? folder : "");
    const path = uniqueNotePath(existing, targetFolder);
    try {
      const template = await newNoteText(vaultId, path);
      const lines = [
        ...Object.entries(properties).map(
          ([name, value]) =>
            `${JSON.stringify(name)}: ${JSON.stringify(value)}`,
        ),
        ...(tag ? [`tags: [${JSON.stringify(tag)}]`] : []),
      ];
      await copper.files.createFile(
        vaultId,
        path,
        template || (lines.length ? `---\n${lines.join("\n")}\n---\n\n` : ""),
      );
      if (template && lines.length) {
        try {
          const { values } = await copper.properties.read(vaultId, path);
          const tags =
            typeof values.tags === "string"
              ? propertyTags(values.tags)
              : [values.tags ?? []].flat();
          await copper.properties.update(vaultId, path, {
            ...properties,
            ...(tag ? { tags: [...new Set([...tags, tag])] } : {}),
          });
        } catch (error) {
          // The note is there already, so it opens as any other.
          showNotice({
            text: operationError(
              "The note doesn’t have the properties of the view",
              error,
            ),
          });
        }
      }
      await indexSavedFile(vaultId, path);
      await refreshVaultData();
      openPinned(path);
    } catch (error) {
      if (!(error instanceof TemplateCanceled))
        window.alert(operationError("Couldn’t create a note", error));
    }
  }

  /** Creates a note called after what the user typed, and opens it. */
  async function createNamedNote(
    title: string,
    contents = "",
    place = nav === "folder" ? folder : "",
  ) {
    if (!vaultId) return;
    const targetFolder = place ? `${place}/` : "";
    const tree = queryClient.getQueryData<FileTreeNode>(
      vaultKeys.tree(vaultId),
    );
    const names = [
      ...collectSupportedFilePaths(tree),
      ...notes.map((note) => note.path),
    ].flatMap((path) =>
      path.startsWith(targetFolder) ? [path.slice(targetFolder.length)] : [],
    );
    const path = `${targetFolder}${journalNotePath(title, new Set(names))}`;
    try {
      const template = contents ? "" : await newNoteText(vaultId, path, title);
      // A name the file can't have still shows in full as the title.
      await copper.files.createFile(
        vaultId,
        path,
        template
          ? fileStem(path) === title
            ? template
            : withTitle(template, title)
          : fileStem(path) === title || contents.startsWith("---\n")
            ? contents
            : `# ${title}\n\n${contents}`,
      );
      await indexSavedFile(vaultId, path);
      await refreshVaultData();
      openPinned(path);
    } catch (error) {
      if (!(error instanceof TemplateCanceled))
        window.alert(operationError("Couldn’t create a note", error));
    }
  }

  /** Creates a note from a template, named by the user. */
  async function createFromTemplate(templatePath: string, name: string) {
    if (!vaultId) return;
    const [template] = await copper.files.read(vaultId, templatePath);
    const path = childPath(
      nav === "folder" ? folder : "",
      isMarkdownPath(name) ? name : `${name}.md`,
    );
    await copper.files.createFile(
      vaultId,
      path,
      await fillAsking(template, fileStem(path)),
    );
    await indexSavedFile(vaultId, path);
    await refreshVaultData();
    openPinned(path);
  }

  /** Opens the note of a day, and makes today's note when it is missing. */
  async function openDailyNote(step: -1 | 0 | 1) {
    if (!vaultId) return;
    const pathOf = (day: Date) => dailyPathOf(settings, day);
    const files = new Set([
      ...collectSupportedFilePaths(
        queryClient.getQueryData<FileTreeNode>(vaultKeys.tree(vaultId)),
      ),
      ...notes.map((note) => note.path),
    ]);
    let day = new Date();
    if (step) {
      const open = session.activePath?.startsWith(settings.dailyFolder)
        ? dayOfNote(session.activePath, pathOf)
        : undefined;
      const next = neighborDay(open ?? day, step, (at) =>
        files.has(pathOf(at)),
      );
      if (!next) {
        showNotice({
          text:
            step < 0
              ? "There is no earlier daily note."
              : "There is no later daily note.",
        });
        return;
      }
      day = next;
    }
    const path = pathOf(day);
    if (files.has(path)) {
      openPinned(path);
      return;
    }
    try {
      await copper.files.createFile(
        vaultId,
        path,
        await dailyNoteStart(vaultId, settings, path, day),
      );
      await indexSavedFile(vaultId, path);
      await refreshVaultData();
      openPinned(path);
    } catch (error) {
      if (!(error instanceof TemplateCanceled))
        window.alert(operationError("Couldn’t open the daily note", error));
    }
  }

  /** Creates an empty board or sketch in a folder and opens it. */
  async function createDrawing(
    kind: DrawingKind,
    targetFolderOverride?: string,
  ) {
    if (!vaultId) return;
    const tree = queryClient.getQueryData<FileTreeNode>(
      vaultKeys.tree(vaultId),
    );
    const existing = new Set(collectSupportedFilePaths(tree));
    const targetFolder =
      targetFolderOverride ?? (nav === "folder" ? folder : "");
    const path = uniqueDrawingPath(kind, targetFolder, existing);
    try {
      await copper.files.createFile(vaultId, path, emptyDrawing(kind));
      await refreshVaultData();
      openPinned(path);
    } catch (error) {
      window.alert(
        operationError(
          kind === "canvas"
            ? "Couldn’t create a board"
            : "Couldn’t create a sketch",
          error,
        ),
      );
    }
  }

  /** Makes a board from the nested list in a note and opens it. */
  async function createOutlineBoard(path: string) {
    if (!vaultId) return;
    try {
      await flushOpenDocuments(vaultId);
      const [contents] = await copper.files.read(vaultId, path);
      const outline = outlineDiagram(contents, fileStem(path));
      if (!outline) {
        showNotice({ text: "This note has no list to make a board from." });
        return;
      }
      openPinned(await createDiagramBoard(queryClient, vaultId, path, outline));
    } catch (error) {
      showNotice({ text: operationError("Couldn’t create a board", error) });
    }
  }

  /** Copies a PDF chosen in a native dialog into the library folder. */
  async function addPdfToLibrary() {
    if (!vaultId) return;
    try {
      await flushOpenDocuments(vaultId);
      const item = await copper.library.addPdf(vaultId, settings.libraryFolder);
      if (!item) return;
      await indexSavedFile(vaultId, item.notePath);
      queryClient.setQueryData(
        vaultKeys.libraryNote(vaultId, item.pdfPath),
        item.notePath,
      );
      await refreshVaultData();
      openPinned(item.pdfPath);
    } catch (error) {
      window.alert(
        operationError("Couldn’t add the PDF to the Library", error),
      );
    }
  }

  /** Shows a page that was just saved as a note. */
  async function openClippedPage({ path, missed }: WebClipResult) {
    await refreshVaultData();
    openPinned(path);
    if (missed)
      showNotice({
        text: `Page saved. ${missed === 1 ? "One picture is still a link" : `${missed} pictures are still links`} to the site, because Copper couldn’t save ${missed === 1 ? "it" : "them"}.`,
      });
  }

  /** Opens the companion note of a PDF beside it, creating or restoring it if needed. */
  async function openLibraryNote(pdfPath: string) {
    if (!vaultId) return;
    try {
      const notePath = await companionNote(queryClient, vaultId, pdfPath);
      updateSession({ type: "open-to-side", path: notePath });
    } catch (error) {
      window.alert(operationError("Couldn’t open the library note", error));
    }
  }

  return {
    createDrawing,
    createOutlineBoard,
    createFromTemplate,
    reportLinks,
    addPdfToLibrary,
    openClippedPage,
    openLibraryNote,
    openDailyNote,
    nameDialog,
    renameFileTo,
    moveFile,
    activateTab,
    historyIndex,
    historyLength: history.length,
    restoreHistory,
    openPreview,
    openPinned,
    pinActive,
    goHistory,
    renameSessionPaths,
    removeSessionPaths,
    flushActiveDocument,
    trashActiveFile,
    renameActiveFile,
    moveActiveArchive,
    createNote,
    createNamedNote,
  };
}

export type NoteWorkspaceActions = ReturnType<typeof useNoteWorkspaceActions>;

function operationError(message: string, error: unknown) {
  return error instanceof Error ? `${message}: ${error.message}` : message;
}

export function uniqueNotePath(existing: ReadonlySet<string>, folder = "") {
  const prefix = folder ? `${folder.replace(/\/+$/, "")}/` : "";
  let candidate = `${prefix}${UNTITLED_NOTE}.md`;
  let suffix = 2;
  while (existing.has(candidate)) {
    candidate = `${prefix}${UNTITLED_NOTE} ${suffix}.md`;
    suffix += 1;
  }
  return candidate;
}
