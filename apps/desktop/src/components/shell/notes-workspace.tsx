import type { Dispatch, ReactNode, RefObject, SetStateAction } from "react";
import { useEffect, useRef, useState } from "react";
import { EditorPane } from "@/components/shell/editor-pane";
import { LeftSidebar } from "@/components/shell/left-sidebar";
import { NoteListPane } from "@/components/shell/note-list-pane";
import { PropertiesPane } from "@/components/shell/properties-pane";
import type { NoteWorkspaceActions } from "@/components/shell/use-note-workspace-actions";
import { PaneResizer } from "@/components/ui/pane-resizer";
import { CopperEditor } from "@/features/editor/copper-editor";
import { DocumentRecoveryBanner } from "@/features/editor/document-recovery-banner";
import { ImageViewer } from "@/features/editor/image-viewer";
import type { NoteExportFormat } from "@/features/export/note-export";
import {
  EXPORT_NOTE_EVENT,
  useNoteExport,
} from "@/features/export/use-note-export";
import type { NoteFileActions } from "@/features/file-tree/note-context-menu";
import type { SupportedFileKind } from "@/features/file-tree/types";
import type {
  SessionAction,
  SessionState,
  SplitSide,
} from "@/features/tabs/session-reducer";
import type { SearchHit } from "@/lib/copper/search";
import type { CopperSettings } from "@/lib/copper/settings";
import { isMacPlatform } from "@/lib/platform";

type SaveStatus = "saved" | "dirty" | "saving" | "error";

/** Narrowest width either editor pane keeps while the editor is split. */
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
  listTitle,
  searchInput,
  searchQuery,
  listSearchOpen,
  searchRef,
  indexState,
  livePreviewEnabled,
  describeFile,
  actions,
  updateSession,
  setNav,
  setFolder,
  setSearchInput,
  setListSearchOpen,
  setLivePreviewEnabled,
  onSearch,
  onToggleNoteList,
  onOpenInTasks,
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
  listTitle: string;
  searchInput: string;
  searchQuery: string;
  listSearchOpen: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  indexState: "idle" | "indexing" | "error";
  livePreviewEnabled: boolean;
  describeFile: (path?: string) => FileDescription;
  actions: NoteWorkspaceActions;
  updateSession: Dispatch<SessionAction>;
  setNav: Dispatch<SetStateAction<string>>;
  setFolder: Dispatch<SetStateAction<string>>;
  setSearchInput: Dispatch<SetStateAction<string>>;
  setListSearchOpen: Dispatch<SetStateAction<boolean>>;
  setLivePreviewEnabled: Dispatch<SetStateAction<boolean>>;
  onSearch: () => void;
  onToggleNoteList: () => void;
  onOpenInTasks?: () => void;
}) {
  const [reading, setReading] = useState<Record<SplitSide, boolean>>({
    left: false,
    right: false,
  });
  const [saveStatus, setSaveStatus] = useState<Record<SplitSide, SaveStatus>>({
    left: "saved",
    right: "saved",
  });
  const groupRef = useRef<HTMLDivElement>(null);
  const split = session.split;
  const focusedSide: SplitSide = split?.side === "left" ? "right" : "left";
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
  const fileActions: NoteFileActions = {
    onRename: (path, returnFocus) =>
      actions.renameActiveFile(path, returnFocus),
    onArchive: (path) => void actions.moveActiveArchive(false, path),
    onRestore: (path) => void actions.moveActiveArchive(true, path),
    onTrash: (path) => void actions.trashActiveFile(path),
  };
  function renderPane(side: SplitSide) {
    const focused = side === focusedSide;
    const pane = focused ? session : split;
    if (!pane) return null;
    const path = pane.activePath;
    const file = focused
      ? { kind: activeFileKind, archived: activeIsArchived }
      : describeFile(path);
    const markdown = file.kind === "markdown";
    const leftmost = side === "left";
    const rightmost = side === (split ? "right" : "left");
    const paneReading = reading[side] && markdown;
    const setPaneReading = (value: boolean) =>
      setReading((current) => ({ ...current, [side]: value }));
    const focusPane = () => updateSession({ type: "focus-pane" });
    const label = split
      ? `${side === "left" ? "Left" : "Right"} editor`
      : "Editor";
    return (
      <EditorPane
        key={side}
        label={label}
        paneSide={side}
        split={Boolean(split)}
        focused={focused}
        onFocusPane={focusPane}
        navigationControls={leftmost}
        canOpenToSide={
          Boolean(path) && (Boolean(split) || pane.tabs.length > 1)
        }
        onOpenToSide={() => updateSession({ type: "open-to-side", path })}
        onCloseSplit={() => updateSession({ type: "close-split" })}
        reading={paneReading}
        onRead={() => setPaneReading(!reading[side])}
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
        saveStatus={saveStatus[side]}
        tabs={pane.tabs}
        onActivateTab={(tab) => updateSession({ type: "activate", path: tab })}
        onPinTab={(tab) => updateSession({ type: "pin", path: tab })}
        onCloseTab={(tab) => updateSession({ type: "close", path: tab })}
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
        {children ??
          (vaultId && path && file.kind ? (
            file.kind === "image" ? (
              <ImageViewer key={path} vaultId={vaultId} path={path} />
            ) : (
              <CopperEditor
                reading={paneReading}
                focused={focused}
                onEdit={() => setPaneReading(false)}
                onLink={actions.openPinned}
                key={`${vaultId}:${path}:${file.kind}`}
                vaultId={vaultId}
                path={path}
                fileKind={file.kind}
                livePreviewEnabled={livePreviewEnabled}
                onSaveStatus={(status) =>
                  setSaveStatus((current) =>
                    current[side] === status
                      ? current
                      : { ...current, [side]: status },
                  )
                }
                onInteraction={focused ? actions.pinActive : undefined}
              />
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
            onNewNote={() => void actions.createNote("")}
            platform={platform}
            leftCollapsed={false}
            onToggleLeft={() => updateSession({ type: "toggle-left" })}
            favorites={favoriteNotes}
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
      {settings.navigationLayout === "note-list" ? (
        <>
          <NoteListPane
            title={listTitle}
            vaultId={vaultId}
            scope={nav === "folder" ? folder : "all"}
            notesOverride={nav === "favorites" ? favoriteNotes : undefined}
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
      <div className="copper-editor-group" ref={groupRef}>
        <div
          className="copper-editor-panes"
          data-split={split ? true : undefined}
        >
          {renderPane("left")}
          {split ? (
            <>
              <PaneResizer
                cssVar="--split-pane-width"
                label="Resize editor panes"
                min={MIN_SPLIT_PANE}
                max={4000}
                invert
                measure={() =>
                  groupRef.current
                    ?.querySelector('[data-pane-side="right"]')
                    ?.getBoundingClientRect().width
                }
                maxFor={() => {
                  const width = groupRef.current?.getBoundingClientRect().width;
                  // Leave the other pane its minimum width once layout is known.
                  return width ? width - MIN_SPLIT_PANE : 4000;
                }}
              />
              {renderPane("right")}
            </>
          ) : null}
        </div>
      </div>
      {actions.nameDialog}
      {activeIsMarkdown && !session.rightCollapsed ? (
        <>
          <PaneResizer cssVar="--properties-width" min={220} max={420} invert />
          <PropertiesPane
            onClose={() => updateSession({ type: "set-right", value: true })}
            vaultId={vaultId}
            path={selectedPath}
            onOpen={actions.openPinned}
            onDocumentInteraction={actions.pinActive}
          />
        </>
      ) : null}
    </div>
  );
}
