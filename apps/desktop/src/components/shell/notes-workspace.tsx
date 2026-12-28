import type {
  ComponentProps,
  Dispatch,
  ReactNode,
  RefObject,
  SetStateAction,
} from "react";
import { useEffect, useRef, useState } from "react";
import { EditorPane } from "@/components/shell/editor-pane";
import { focusEditorPane } from "@/components/shell/editor-pane-focus";
import { LeftSidebar } from "@/components/shell/left-sidebar";
import { NoteListPane } from "@/components/shell/note-list-pane";
import {
  isNotePage,
  MAP_NAV,
  NOTE_PAGES,
  type NotePage,
  PROPERTIES_NAV,
  SEARCH_NAV,
} from "@/components/shell/note-pages";
import { PropertiesPane } from "@/components/shell/properties-pane";
import { SplitDivider } from "@/components/shell/split-divider";
import type { NoteWorkspaceActions } from "@/components/shell/use-note-workspace-actions";
import { WorkspaceTopBar } from "@/components/shell/workspace-top-bar";
import { PaneResizer } from "@/components/ui/pane-resizer";
import { BoardPane } from "@/features/boards/board-pane";
import { CombinedPane } from "@/features/combined/combined-pane";
import { WEEK_NAV } from "@/features/daily-week/week-nav";
import { WeekPane } from "@/features/daily-week/week-pane";
import {
  DataFilePane,
  hasDataView,
} from "@/features/data-files/data-file-pane";
import { CopperEditor } from "@/features/editor/copper-editor";
import { DocumentRecoveryBanner } from "@/features/editor/document-recovery-banner";
import { ImageViewer } from "@/features/editor/image-viewer";
import { PinnedPreviews } from "@/features/editor/pinned-previews";
import type { NoteExportFormat } from "@/features/export/note-export";
import {
  EXPORT_NOTE_EVENT,
  useNoteExport,
} from "@/features/export/use-note-export";
import { isMarkdownPath } from "@/features/file-tree/file-names";
import type { NoteFileActions } from "@/features/file-tree/note-context-menu";
import { useVaultTree } from "@/features/file-tree/queries";
import {
  collectSupportedFilePaths,
  type SupportedFileKind,
} from "@/features/file-tree/types";
import { PdfReaderPane } from "@/features/library/pdf-reader-pane";
import { READING_NAV, ReadingKeeper } from "@/features/library/reading-list";
import { ReadingPage } from "@/features/library/reading-page";
import { LinkMapPane } from "@/features/link-map/link-map-pane";
import {
  NoteMap,
  setNoteMap,
  useNoteMapOpen,
} from "@/features/link-map/note-map";
import { MediaPlayer } from "@/features/media/media-player";
import { OtherFilePane } from "@/features/media/other-file-pane";
import { TODOS_NAV } from "@/features/note-todos/queries";
import { TodosPane } from "@/features/note-todos/todos-pane";
import {
  NoteViewPane,
  NoteViewSwitch,
} from "@/features/note-views/note-view-pane";
import { PropertiesPage } from "@/features/properties/properties-page";
import { REVIEW_NAV } from "@/features/review/queries";
import { ReviewPane } from "@/features/review/review-pane";
import { SearchPage } from "@/features/search/search-page";
import type { SavedSearchesModel } from "@/features/search/use-saved-searches";
import { SketchPane } from "@/features/sketch/sketch-pane";
import {
  editorPanes,
  MAX_EDITOR_PANES,
  type SessionAction,
  type SessionState,
} from "@/features/tabs/session-reducer";
import type { NoteRecord, NoteView } from "@/lib/copper/note-views";
import type { SavedSearch } from "@/lib/copper/saved-searches";
import type { SearchHit } from "@/lib/copper/search";
import type { CopperSettings } from "@/lib/copper/settings";
import { isMacPlatform } from "@/lib/platform";
import { kindOfName } from "../../../shared/file-kinds";
import { isJournalSourcePath } from "../../../shared/journal";
import type { PropertyScalar } from "../../../shared/moved-value";

type SaveStatus = "saved" | "dirty" | "saving" | "error";

/** Narrowest width each editor pane keeps while the editor is split. */
const MIN_SPLIT_PANE = 280;

export interface FileDescription {
  kind?: SupportedFileKind;
  archived: boolean;
}

export function NotesWorkspace({
  children,
  vaultId,
  vaultName,
  platform,
  session,
  settings,
  nav,
  folder,
  selectedPath,
  activeFileKind,
  activeIsArchived,
  activeIsMarkdown,
  favoriteNotes,
  savedSearches,
  activeSavedSearchId,
  savedSearchNotes,
  onOpenSavedSearch,
  listTitle,
  searchInput,
  searchQuery,
  listSearchOpen,
  searchRef,
  indexState,
  livePreviewEnabled,
  describeFile,
  actions,
  onOpenLink,
  updateSession,
  setNav,
  setFolder,
  setSearchInput,
  setListSearchOpen,
  setLivePreviewEnabled,
  onSearch,
  onToggleNoteList,
  onOpenInTasks,
  view,
  page,
  onOpenPage,
  onOpenIssue,
  onChangeView,
  onMoveNote,
  onNewInView,
  onNewFromTemplate,
  onClipPage,
  onNewView,
  onOpenFolder,
  folderLooks = {},
}: {
  children?: ReactNode;
  vaultId?: string;
  vaultName: string;
  platform?: string;
  session: SessionState;
  settings: CopperSettings;
  nav: string;
  folder: string;
  selectedPath?: string;
  activeFileKind?: SupportedFileKind;
  activeIsArchived: boolean;
  activeIsMarkdown: boolean;
  favoriteNotes: SearchHit[];
  savedSearches?: SavedSearchesModel;
  activeSavedSearchId?: string;
  /** Results of the saved search shown in the note list. */
  savedSearchNotes?: SearchHit[];
  onOpenSavedSearch?: (search: SavedSearch) => void;
  listTitle: string;
  searchInput: string;
  searchQuery: string;
  listSearchOpen: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  indexState: "idle" | "indexing" | "error";
  livePreviewEnabled: boolean;
  describeFile: (path?: string) => FileDescription;
  actions: NoteWorkspaceActions;
  /** Opens a link target from a note, which can be a Journal entry. */
  onOpenLink?: (path: string) => void;
  updateSession: Dispatch<SessionAction>;
  setNav: Dispatch<SetStateAction<string>>;
  setFolder: Dispatch<SetStateAction<string>>;
  setSearchInput: Dispatch<SetStateAction<string>>;
  setListSearchOpen: Dispatch<SetStateAction<boolean>>;
  setLivePreviewEnabled: Dispatch<SetStateAction<boolean>>;
  onSearch: () => void;
  onToggleNoteList: () => void;
  onOpenInTasks?: () => void;
  /** The saved search that fills the workspace as a table or board. */
  view?: { search: SavedSearch; notes?: NoteRecord[] };
  /** Fills the workspace, such as the to-dos of all notes. */
  page?: NotePage;
  onOpenPage?: (page: NotePage) => void;
  onOpenIssue?: (id: string) => void;
  onChangeView?: (search: SavedSearch, view: NoteView) => void;
  onMoveNote?: (path: string, name: string, value: PropertyScalar) => void;
  onNewInView?: (
    search: SavedSearch,
    values: Record<string, PropertyScalar>,
  ) => void;
  onNewFromTemplate?: () => void;
  onClipPage?: () => void;
  onNewView?: () => void;
  onOpenFolder?: (folder: string) => void;
  /** How folders look in the sidebar and above a note's title. */
  folderLooks?: Pick<
    ComponentProps<typeof LeftSidebar>,
    | "folderStyles"
    | "onFolderStyle"
    | "onShowCards"
    | "hiddenFolders"
    | "onHideFolder"
  >;
}) {
  // Reading mode and save status belong to a pane, keyed by its stable id.
  const [reading, setReading] = useState<Record<number, boolean>>({});
  const [saveStatus, setSaveStatus] = useState<Record<number, SaveStatus>>({});
  const activeSavedSearch = savedSearches?.find(activeSavedSearchId);
  const panesRef = useRef<HTMLDivElement>(null);
  const noteMapOpen = useNoteMapOpen();
  // A view takes the place of the note list and the editor.
  const filled = Boolean(view) || page !== undefined;
  const panes = editorPanes(session);
  const split = panes.length > 1;
  const sizes =
    session.split?.sizes ?? panes.map(() => 1 / Math.max(1, panes.length));
  const canAddPane = panes.length < MAX_EDITOR_PANES;
  const paneIds = panes.map((pane) => pane.id).join(",");
  // Forget closed panes so a later pane that reuses an id starts fresh.
  useEffect(() => {
    const live = new Set(paneIds.split(",").map(Number));
    const prune = <T,>(current: Record<number, T>) => {
      const kept = Object.entries(current).filter(([id]) =>
        live.has(Number(id)),
      );
      return kept.length === Object.keys(current).length
        ? current
        : (Object.fromEntries(kept) as Record<number, T>);
    };
    setReading(prune);
    setSaveStatus(prune);
  }, [paneIds]);
  const noteExport = useNoteExport(vaultId);
  const exportPath = activeIsMarkdown ? selectedPath : undefined;
  const runExport = noteExport.run;
  useEffect(() => {
    const onExport = (event: Event) =>
      void runExport(
        exportPath,
        (event as CustomEvent<NoteExportFormat>).detail,
      );
    window.addEventListener(EXPORT_NOTE_EVENT, onExport);
    return () => window.removeEventListener(EXPORT_NOTE_EVENT, onExport);
  }, [exportPath, runExport]);
  const tree = useVaultTree(vaultId);
  const picturesBeside = (path: string) => {
    const folderOf = (file: string) => file.slice(0, file.lastIndexOf("/") + 1);
    return collectSupportedFilePaths(tree.data).filter(
      (file) =>
        kindOfName(file) === "image" && folderOf(file) === folderOf(path),
    );
  };
  const fileActions: NoteFileActions = {
    vaultId,
    onRename: (path, returnFocus) =>
      actions.renameActiveFile(path, returnFocus),
    onArchive: (path) => void actions.moveActiveArchive(false, path),
    onRestore: (path) => void actions.moveActiveArchive(true, path),
    onTrash: (path) => void actions.trashActiveFile(path),
  };
  function renderPane(pane: (typeof panes)[number], index: number) {
    const focused = pane.focused;
    // A page over the tabs can have editors of its own. Commands of the window
    // must not reach the note under it.
    const takesCommands = focused && !filled;
    const path = pane.activePath;
    const file = focused
      ? { kind: activeFileKind, archived: activeIsArchived }
      : describeFile(path);
    const markdown = file.kind === "markdown";
    const leftmost = index === 0;
    const rightmost = index === panes.length - 1;
    const paneReading = Boolean(reading[pane.id]) && markdown;
    const setPaneReading = (value: boolean) =>
      setReading((current) => ({ ...current, [pane.id]: value }));
    const focusPane = () => updateSession({ type: "focus-pane", index });
    const label = split ? `Editor ${index + 1} of ${panes.length}` : "Editor";
    return (
      <EditorPane
        key={pane.id}
        label={label}
        paneId={pane.id}
        split={split}
        focused={focused}
        onFocusPane={focusPane}
        navigationControls={leftmost}
        canOpenToSide={Boolean(path) && (split || pane.tabs.length > 1)}
        onOpenToSide={() => updateSession({ type: "open-to-side", path })}
        onClosePane={() => updateSession({ type: "close-pane", index })}
        onCloseSplit={() => updateSession({ type: "close-split" })}
        canAddPane={canAddPane}
        onDropTab={(dropped, at) => {
          updateSession({
            type: "move-tab",
            path: dropped,
            pane: index,
            index: at,
          });
          focusEditorPane();
        }}
        onDropTabOnEditor={(dropped, zone) => {
          updateSession(
            zone === "into"
              ? { type: "move-tab", path: dropped, pane: index }
              : { type: "move-tab", path: dropped, pane: index, newPane: zone },
          );
          focusEditorPane();
        }}
        reading={paneReading}
        onRead={() => setPaneReading(!paneReading)}
        vaultId={vaultId}
        folderStyles={folderLooks.folderStyles}
        onOpenFolder={onOpenFolder}
        path={path}
        fileKind={file.kind}
        archived={file.archived}
        favorited={Boolean(
          markdown && path && session.favorites.includes(path),
        )}
        livePreviewEnabled={livePreviewEnabled}
        onToggleFavorite={() =>
          path && updateSession({ type: "toggle-favorite", path })
        }
        onToggleSource={() => setLivePreviewEnabled((value) => !value)}
        onRename={(name, returnFocus) =>
          name === undefined
            ? actions.renameActiveFile(path, returnFocus)
            : path
              ? actions.renameFileTo(path, name, true)
              : undefined
        }
        onArchive={() => void actions.moveActiveArchive(false, path)}
        onRestore={() => void actions.moveActiveArchive(true, path)}
        onTrash={() => void actions.trashActiveFile(path)}
        saveStatus={saveStatus[pane.id] ?? "saved"}
        tabs={pane.tabs}
        onGroupTab={(path, group, toggle) =>
          updateSession({ type: "group-tab", path, group, toggle })
        }
        onActivateTab={actions.activateTab}
        onPinTab={(tab) => updateSession({ type: "pin", path: tab })}
        onCloseTab={(tab) => updateSession({ type: "close", path: tab })}
        onCloseTabs={(tab, which) =>
          updateSession({ type: "close-many", path: tab, which })
        }
        onReorderTab={(from, to) => {
          if (!focused) focusPane();
          updateSession({ type: "reorder", from, to });
        }}
        onDocumentInteraction={focused ? actions.pinActive : undefined}
        leftRestoreControl={
          leftmost &&
          session.leftCollapsed &&
          settings.navigationLayout === "tree"
        }
        onToggleLeft={() => updateSession({ type: "toggle-left" })}
        canGoBack={actions.historyIndex > 0}
        canGoForward={
          actions.historyIndex >= 0 &&
          actions.historyIndex < actions.historyLength - 1
        }
        onBack={() => actions.goHistory(-1)}
        onForward={() => actions.goHistory(1)}
        onSearch={onSearch}
        noteListVisible={settings.navigationLayout === "note-list"}
        onToggleNoteList={onToggleNoteList}
        rightCollapsed={rightmost && activeIsMarkdown && session.rightCollapsed}
        onToggleRight={() => updateSession({ type: "toggle-right" })}
        onOpenInTasks={focused ? onOpenInTasks : undefined}
        onExport={
          markdown && path
            ? (format) => void runExport(path, format)
            : undefined
        }
        exportBusy={noteExport.busy}
        exportMessage={focused ? noteExport.message : null}
        onDismissExportMessage={noteExport.dismiss}
      >
        {focused ? (
          <DocumentRecoveryBanner
            vaultId={vaultId}
            activePath={path}
            onOpen={actions.openPinned}
          />
        ) : null}
        {vaultId && path && (markdown || file.kind === "pdf") && !filled ? (
          <ReadingKeeper vaultId={vaultId} path={path} />
        ) : null}
        {children ??
          (vaultId && path && file.kind ? (
            file.kind === "image" ? (
              <ImageViewer
                vaultId={vaultId}
                path={path}
                pictures={picturesBeside(path)}
                onOpen={actions.openPreview}
              />
            ) : file.kind === "audio" || file.kind === "video" ? (
              <MediaPlayer key={path} vaultId={vaultId} path={path} />
            ) : file.kind === "other" ? (
              <OtherFilePane key={path} vaultId={vaultId} path={path} />
            ) : file.kind === "canvas" ? (
              <BoardPane
                key={path}
                vaultId={vaultId}
                path={path}
                onOpenFile={(target) =>
                  onOpenLink && isJournalSourcePath(target)
                    ? onOpenLink(target)
                    : updateSession({ type: "open-to-side", path: target })
                }
              />
            ) : file.kind === "sketch" ? (
              <SketchPane key={path} vaultId={vaultId} path={path} />
            ) : file.kind === "pdf" ? (
              <PdfReaderPane
                key={path}
                vaultId={vaultId}
                path={path}
                onOpenNote={(notePath) =>
                  updateSession({ type: "open-to-side", path: notePath })
                }
              />
            ) : (
              withDataView(
                {
                  path,
                  vaultId,
                  focused: takesCommands,
                  livePreview: livePreviewEnabled && !paneReading,
                  onOpen: onOpenLink ?? actions.openPinned,
                },
                <CopperEditor
                  reading={paneReading}
                  focused={takesCommands}
                  onEdit={() => setPaneReading(false)}
                  onLink={onOpenLink ?? actions.openPinned}
                  key={`${vaultId}:${path}:${file.kind}`}
                  vaultId={vaultId}
                  path={path}
                  fileKind={file.kind}
                  livePreviewEnabled={livePreviewEnabled}
                  onSaveStatus={(status) =>
                    setSaveStatus((current) =>
                      (current[pane.id] ?? "saved") === status
                        ? current
                        : { ...current, [pane.id]: status },
                    )
                  }
                  onInteraction={focused ? actions.pinActive : undefined}
                />,
              )
            )
          ) : null)}
      </EditorPane>
    );
  }

  return (
    <div className="copper-panes">
      {!session.leftCollapsed ? (
        <>
          <LeftSidebar
            selectedNav={nav}
            onSelectNav={(id) => {
              if (isNotePage(id)) {
                onOpenPage?.(id);
                return;
              }
              setNav(id);
              setFolder("");
              setSearchInput("");
            }}
            vaultId={vaultId}
            vaultName={vaultName}
            selectedPath={
              settings.navigationLayout === "note-list" && nav === "folder"
                ? folder
                : selectedPath
            }
            treeMode={settings.navigationLayout === "tree" ? "tree" : "folders"}
            onSelectPath={(path, kind) => {
              if (kind === "directory") {
                setNav(path ? "folder" : "all");
                setFolder(path);
                setSearchInput("");
              } else actions.openPreview(path);
            }}
            onPinFile={actions.openPinned}
            onOpenLibraryNote={(path) => void actions.openLibraryNote(path)}
            onNewDrawing={(folder, kind) =>
              void actions.createDrawing(kind, folder)
            }
            onNewNote={() => void actions.createNote("")}
            platform={platform}
            leftCollapsed={false}
            onToggleLeft={() => updateSession({ type: "toggle-left" })}
            favorites={favoriteNotes}
            savedSearches={savedSearches}
            selectedSearchId={activeSavedSearchId}
            onOpenSavedSearch={onOpenSavedSearch}
            onNewFromTemplate={onNewFromTemplate}
            onClipPage={onClipPage}
            onNewView={onNewView}
            onLinksUpdated={actions.reportLinks}
            {...folderLooks}
            fileActions={fileActions}
            onFileCreated={actions.openPinned}
            onPathRenamed={actions.renameSessionPaths}
            onPathRemoved={actions.removeSessionPaths}
            onBeforeFileOperation={actions.flushActiveDocument}
          />
          <PaneResizer
            cssVar="--left-sidebar-width"
            min={180}
            max={420}
            lineBelowHeader={isMacPlatform(platform)}
          />
        </>
      ) : null}
      {view ? (
        <div className="copper-note-view-pane">
          <WorkspaceTopBar
            title={view.search.name}
            canGoBack={false}
            canGoForward={false}
            firstVisible={session.leftCollapsed}
            onRestoreSidebar={
              session.leftCollapsed
                ? () => updateSession({ type: "toggle-left" })
                : undefined
            }
            onSearch={onSearch}
          />
          <NoteViewPane
            key={view.search.id}
            vaultId={vaultId}
            search={view.search}
            notes={view.notes}
            onChange={(next) => onChangeView?.(view.search, next)}
            onOpen={actions.openPreview}
            onPin={actions.openPinned}
            onNewNote={(values) => onNewInView?.(view.search, values)}
            onMoveNote={(path, name, value) => onMoveNote?.(path, name, value)}
            fileActions={fileActions}
          />
        </div>
      ) : null}
      {page && vaultId ? (
        <div className="copper-note-view-pane">
          <WorkspaceTopBar
            title={NOTE_PAGES[page]}
            canGoBack={false}
            canGoForward={false}
            firstVisible={session.leftCollapsed}
            onRestoreSidebar={
              session.leftCollapsed
                ? () => updateSession({ type: "toggle-left" })
                : undefined
            }
            onSearch={onSearch}
          />
          {page === TODOS_NAV ? (
            <TodosPane
              vaultId={vaultId}
              onOpen={(path) => actions.openPinned(path)}
              onOpenIssue={onOpenIssue}
            />
          ) : page === REVIEW_NAV ? (
            <ReviewPane
              vaultId={vaultId}
              onOpen={onOpenLink ?? actions.openPinned}
            />
          ) : page === WEEK_NAV ? (
            <WeekPane
              vaultId={vaultId}
              livePreview={livePreviewEnabled}
              onOpen={onOpenLink ?? actions.openPinned}
            />
          ) : page === READING_NAV ? (
            <ReadingPage
              vaultId={vaultId}
              onOpen={(path) => actions.openPinned(path)}
            />
          ) : page === MAP_NAV ? (
            <LinkMapPane
              vaultId={vaultId}
              selectedPath={selectedPath}
              onOpen={(path) => actions.openPinned(path)}
            />
          ) : page === SEARCH_NAV ? (
            <SearchPage
              vaultId={vaultId}
              onOpen={(path) => actions.openPinned(path)}
            />
          ) : (
            <PropertiesPage
              vaultId={vaultId}
              onRenameInViews={savedSearches?.renameProperty}
              onOpen={(path) => actions.openPinned(path)}
            />
          )}
        </div>
      ) : null}
      {!filled && settings.navigationLayout === "note-list" ? (
        <>
          <NoteListPane
            viewSwitch={
              activeSavedSearch && onChangeView ? (
                <NoteViewSwitch
                  compact
                  mode="list"
                  onChange={(mode) => {
                    const {
                      id: _id,
                      name: _name,
                      query: _query,
                      ...current
                    } = activeSavedSearch;
                    if (mode !== "list")
                      onChangeView(activeSavedSearch, {
                        ...current,
                        view: mode,
                      });
                  }}
                />
              ) : undefined
            }
            title={listTitle}
            vaultId={vaultId}
            scope={nav === "folder" ? folder : "all"}
            notesOverride={
              nav === "favorites" ? favoriteNotes : savedSearchNotes
            }
            searchInput={searchInput}
            onSearchInput={setSearchInput}
            searchOpen={listSearchOpen}
            onSearchOpen={setListSearchOpen}
            searchQuery={searchQuery}
            selectedPath={selectedPath}
            onOpen={actions.openPreview}
            onPin={actions.openPinned}
            fileActions={fileActions}
            onNewNote={() => void actions.createNote()}
            searchRef={searchRef}
            indexing={indexState === "indexing"}
            indexError={indexState === "error"}
            leftRestoreControl={session.leftCollapsed}
            onToggleLeft={() => updateSession({ type: "toggle-left" })}
          />
          <PaneResizer cssVar="--note-list-width" min={220} max={480} />
        </>
      ) : null}
      <div className="copper-editor-group" hidden={filled}>
        <div
          className="copper-editor-panes"
          ref={panesRef}
          data-split={split ? true : undefined}
          data-pane-count={panes.length}
        >
          {panes.map((pane, index) => (
            <div
              key={pane.id}
              className="copper-editor-slot"
              style={split ? { flexGrow: sizes[index] } : undefined}
            >
              {index > 0 ? (
                <SplitDivider
                  index={index - 1}
                  sizes={sizes}
                  containerRef={panesRef}
                  minPanePx={MIN_SPLIT_PANE}
                  onResize={(next) =>
                    updateSession({ type: "resize-panes", sizes: next })
                  }
                />
              ) : null}
              {renderPane(pane, index)}
            </div>
          ))}
        </div>
        {noteMapOpen &&
        vaultId &&
        selectedPath &&
        (activeIsMarkdown || activeFileKind === "canvas") ? (
          <NoteMap
            vaultId={vaultId}
            path={selectedPath}
            onOpen={actions.openPinned}
            onClose={() => setNoteMap(false)}
          />
        ) : null}
      </div>
      {vaultId && (
        <PinnedPreviews
          key={vaultId}
          vaultId={vaultId}
          onOpenToSide={(path) => {
            // A heading jump can already have focused the visible destination.
            const index = panes.findIndex((pane) => pane.activePath === path);
            if (index >= 0) updateSession({ type: "focus-pane", index });
            else updateSession({ type: "open-to-side", path });
          }}
        />
      )}
      {actions.nameDialog}
      {!filled && activeIsMarkdown && !session.rightCollapsed ? (
        <>
          <PaneResizer cssVar="--properties-width" min={220} max={420} invert />
          <PropertiesPane
            onClose={() => updateSession({ type: "set-right", value: true })}
            vaultId={vaultId}
            path={selectedPath}
            onOpen={actions.openPinned}
            onDocumentInteraction={actions.pinActive}
            onAllProperties={onOpenPage && (() => onOpenPage(PROPERTIES_NAV))}
          />
        </>
      ) : null}
    </div>
  );
}

/** Tables and trees for data files, and one page for a list of notes. */
function withDataView(
  combined: Omit<ComponentProps<typeof CombinedPane>, "editor">,
  editor: ReactNode,
) {
  const { path, vaultId } = combined;
  return hasDataView(path) ? (
    <DataFilePane key={path} vaultId={vaultId} path={path} editor={editor} />
  ) : isMarkdownPath(path) && !path.startsWith(".") ? (
    <CombinedPane key={path} {...combined} editor={editor} />
  ) : (
    editor
  );
}
