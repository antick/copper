import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Archive,
  ArchiveRestore,
  BookMarked,
  BookOpen,
  ChevronRight,
  Circle,
  Code2,
  Columns2,
  FileCode2,
  FileDown,
  FileOutput,
  FolderInput,
  History,
  ListChecks,
  LoaderCircle,
  MoreHorizontal,
  PanelRight,
  PanelRightClose,
  Pencil,
  PenLine,
  Sparkles,
  SquareKanban,
  Star,
  Trash2,
  TriangleAlert,
  Type,
  Volume2,
  X,
} from "lucide-react";
import type React from "react";
import { type ReactNode, useRef, useState } from "react";
import { runCommand } from "@/app/commands/registry";
import { DocumentTitle } from "@/components/shell/document-title";
import { DropCapItem } from "@/components/shell/drop-cap-item";
import { focusEditorPane } from "@/components/shell/editor-pane-focus";
import { FormatBarItem } from "@/components/shell/format-bar-item";
import { showNotice } from "@/components/shell/notice";
import { StayOnTopButton } from "@/components/shell/stay-on-top";
import { WorkspaceTopBar } from "@/components/shell/workspace-top-bar";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  openAssistant,
  useAssistantReady,
} from "@/features/assistant/assistant-store";
import { requestNoteCheck } from "@/features/editor/note-check";
import { setQuietMode } from "@/features/editor/quiet-mode";
import { toggleSidePreview } from "@/features/editor/side-preview";
import { useTitleInNote } from "@/features/editor/use-title-in-note";
import type { NoteExportFormat } from "@/features/export/note-export";
import type { NoteExportMessage } from "@/features/export/use-note-export";
import { isMarkdownPath } from "@/features/file-tree/file-names";
import { placeItems } from "@/features/file-tree/file-place-items";
import type { SupportedFileKind } from "@/features/file-tree/types";
import { FocusLink } from "@/features/focus/links";
import { showNoteHistory } from "@/features/git/note-history-dialog";
import { readingMenuItems } from "@/features/library/reading-list";
import { useLocks } from "@/features/locks/locks";
import { ReviewItem } from "@/features/review/review-item";
import { EditorTypographyControls } from "@/features/settings/editor-typography-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { tabFolders } from "@/features/tabs/tab-folders";
import type { EditorTab } from "@/features/tabs/types";
import { requestApp } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import type { FolderStyles } from "@/lib/copper/folder-styles";
import { messageOf } from "@/lib/message-of";
import { fileStem } from "@/lib/paths";
import { isEditorKind } from "../../../shared/file-kinds";
import { lockAround } from "../../../shared/locks";
import { isTaskSourcePath } from "../../../shared/task-paths";

/** Drag data type that carries a note tab's path between editor panes. */
export const NOTE_TAB_DRAG_TYPE = "application/x-copper-note-tab";

export type EditorDropZone = "before" | "after" | "into";

/** Where a tab dropped on an editor goes: a new pane at either edge, or into it. */
export function editorDropZone(
  clientX: number,
  rect: { left: number; width: number },
  canAddPane: boolean,
): EditorDropZone {
  if (canAddPane && rect.width > 0) {
    const offset = (clientX - rect.left) / rect.width;
    if (offset < 0.25) return "before";
    if (offset > 0.75) return "after";
  }
  return "into";
}

const SAVE_CHROME = {
  dirty: { label: "Unsaved changes", icon: Circle, className: "is-dirty" },
  saving: { label: "Saving…", icon: LoaderCircle, className: "is-saving" },
  error: { label: "Save failed", icon: TriangleAlert, className: "is-error" },
} as const;

export function EditorPane({
  reading,
  onRead,
  children,
  path,
  fileKind,
  archived = false,
  favorited,
  livePreviewEnabled,
  onToggleFavorite,
  onToggleSource,
  onRename,
  onArchive,
  onRestore,
  onTrash,
  saveStatus = "saved",
  tabs = [],
  onGroupTab,
  onActivateTab,
  onPinTab,
  onCloseTab,
  onCloseTabs,
  onReorderTab,
  onDocumentInteraction,
  leftRestoreControl = false,
  onToggleLeft,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onSearch,
  noteListVisible = true,
  onToggleNoteList,
  rightCollapsed,
  onToggleRight,
  onOpenInTasks,
  onExport,
  exportBusy = false,
  exportMessage,
  onDismissExportMessage,
  label = "Editor",
  paneId,
  split = false,
  focused = true,
  onFocusPane,
  navigationControls = true,
  canOpenToSide = false,
  onOpenToSide,
  onCloseSplit,
  onClosePane,
  canAddPane = false,
  onDropTab,
  onDropTabOnEditor,
  folderStyles,
  onOpenFolder,
  vaultId,
}: {
  children?: ReactNode;
  label?: string;
  folderStyles?: FolderStyles;
  onOpenFolder?: (folder: string) => void;
  vaultId?: string;
  paneId?: number;
  onClosePane?: () => void;
  canAddPane?: boolean;
  /** A note tab from another pane was dropped on this pane's tab strip. */
  onDropTab?: (path: string, index: number) => void;
  /** A note tab was dropped on this pane's editor. */
  onDropTabOnEditor?: (path: string, zone: EditorDropZone) => void;
  split?: boolean;
  focused?: boolean;
  onFocusPane?: () => void;
  navigationControls?: boolean;
  canOpenToSide?: boolean;
  onOpenToSide?: () => void;
  onCloseSplit?: () => void;
  path?: string;
  fileKind?: SupportedFileKind;
  archived?: boolean;
  reading?: boolean;
  onRead?: () => void;
  tabs?: EditorTab[];
  favorited?: boolean;
  livePreviewEnabled?: boolean;
  saveStatus?: "saved" | "dirty" | "saving" | "error";
  onGroupTab?: (
    path: string,
    group?: EditorTab["group"],
    toggle?: boolean,
  ) => void;
  onActivateTab?: (path: string) => void;
  onPinTab?: (path: string) => void;
  onCloseTab?: (path: string) => void;
  onCloseTabs?: (path: string, which: "others" | "right") => void;
  onReorderTab?: (from: number, to: number) => void;
  onDocumentInteraction?: () => void;
  onToggleFavorite?: () => void;
  onToggleSource?: () => void;
  onRename?: (name?: string, returnFocus?: () => void) => void | Promise<void>;
  onArchive?: () => void;
  onRestore?: () => void;
  onTrash?: () => void;
  leftRestoreControl?: boolean;
  onToggleLeft?: () => void;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onBack?: () => void;
  onForward?: () => void;
  onSearch?: () => void;
  noteListVisible?: boolean;
  onToggleNoteList?: () => void;
  rightCollapsed?: boolean;
  onToggleRight?: () => void;
  onOpenInTasks?: () => void;
  onExport?: (format: NoteExportFormat) => void;
  exportBusy?: boolean;
  exportMessage?: NoteExportMessage | null;
  onDismissExportMessage?: () => void;
}) {
  const markdown = fileKind === "markdown";
  const locks = useLocks(vaultId);
  const locked = Boolean(path && lockAround(path, locks));
  const folders = tabFolders(tabs.map((tab) => tab.path));
  const assistantReady = useAssistantReady();
  const [typographyOpen, setTypographyOpen] = useState(false);
  const titleInNote = useTitleInNote(vaultId, markdown ? path : undefined);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  // Moving a note to the other pane must not return focus to this pane.
  const movedToSide = useRef(false);
  const [dropZone, setDropZone] = useState<EditorDropZone | null>(null);
  const acceptsTab = (event: React.DragEvent) =>
    Boolean(
      onDropTabOnEditor &&
        event.dataTransfer?.types?.includes(NOTE_TAB_DRAG_TYPE),
    );
  const titleButton = useRef<HTMLButtonElement>(null);
  const editable = isEditorKind(fileKind);
  const showProperties = Boolean(rightCollapsed && markdown);
  function focusEditor(event: React.SyntheticEvent) {
    // Window navigation belongs to the focused pane even when rendered on the left.
    if (
      event.target instanceof Element &&
      !event.target.closest("[data-window-navigation]")
    )
      onFocusPane?.();
  }

  return (
    <section
      className="copper-pane copper-pane-editor"
      aria-label={label}
      data-pane-id={paneId}
      data-split={split || undefined}
      data-focused={split ? String(focused) : undefined}
      onPointerDownCapture={focused ? undefined : focusEditor}
      onFocusCapture={focused ? undefined : focusEditor}
    >
      <WorkspaceTopBar
        navigationControls={navigationControls}
        tabs={tabs.map((tab) => ({
          id: tab.path,
          label: tab.path.split("/").at(-1) ?? tab.path,
          detail: folders.get(tab.path),
          preview: tab.preview,
          locked: lockAround(tab.path, locks) !== undefined,
          group: tab.group,
          onGroup: onGroupTab,
          onNewWindow:
            vaultId && isMarkdownPath(tab.path)
              ? () =>
                  void copper.system.openNoteWindow(vaultId, tab.path).then(
                    () => onCloseTab?.(tab.path),
                    (cause: unknown) => showNotice({ text: messageOf(cause) }),
                  )
              : undefined,
        }))}
        activeId={path}
        tabListLabel="Open notes"
        onActivateTab={onActivateTab ?? (() => undefined)}
        onPinTab={onPinTab ?? (() => undefined)}
        onCloseTab={onCloseTab ?? (() => undefined)}
        onReorderTab={onReorderTab}
        onCloseMany={onCloseTabs}
        tabDragType={onDropTab ? NOTE_TAB_DRAG_TYPE : undefined}
        onDropTab={onDropTab}
        firstVisible={leftRestoreControl}
        onRestoreSidebar={leftRestoreControl ? onToggleLeft : undefined}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onBack={onBack}
        onForward={onForward}
        onSearch={onSearch}
        navigationVisible={noteListVisible}
        onToggleNavigation={onToggleNoteList}
        actions={
          <>
            {navigationControls ? <StayOnTopButton /> : null}
            {path && (
              <FocusLink
                target={{
                  key: `note:${path}`,
                  label: path.split("/").at(-1) ?? path,
                  project: "Notes",
                }}
              />
            )}
            {markdown && onRead && (
              <Tooltip content="Reading mode">
                <IconButton
                  label="Reading mode"
                  aria-pressed={reading}
                  onClick={onRead}
                >
                  <BookOpen size={16} />
                </IconButton>
              </Tooltip>
            )}
            {editable && saveStatus !== "saved" ? (
              <SaveIndicator status={saveStatus} />
            ) : null}
            {onOpenInTasks ? (
              <Tooltip content="Open in Tasks">
                <IconButton label="Open in Tasks" onClick={onOpenInTasks}>
                  <SquareKanban size={16} strokeWidth={1.75} />
                </IconButton>
              </Tooltip>
            ) : null}
            {markdown && !(path && isTaskSourcePath(path)) ? (
              <Tooltip content={favorited ? "Unfavorite" : "Favorite"}>
                <IconButton
                  label="Favorite note"
                  onClick={() => {
                    onDocumentInteraction?.();
                    onToggleFavorite?.();
                  }}
                  disabled={!path}
                >
                  <Star
                    size={16}
                    strokeWidth={1.75}
                    fill={favorited ? "currentColor" : "none"}
                  />
                </IconButton>
              </Tooltip>
            ) : null}
            <DropdownMenu.Root>
              <Tooltip content="More file actions">
                <DropdownMenu.Trigger asChild ref={menuTrigger}>
                  <IconButton label="More file actions" disabled={!path}>
                    <MoreHorizontal size={16} strokeWidth={1.75} />
                  </IconButton>
                </DropdownMenu.Trigger>
              </Tooltip>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  className="copper-menu"
                  align="end"
                  onCloseAutoFocus={(event) => {
                    if (movedToSide.current) {
                      movedToSide.current = false;
                      event.preventDefault();
                      focusEditorPane();
                    } else if (typographyOpen) event.preventDefault();
                  }}
                >
                  <DropdownMenu.Item
                    className="copper-menu-item copper-menu-item-with-icon"
                    onSelect={() => {
                      onDocumentInteraction?.();
                      onRename?.(undefined, () => menuTrigger.current?.focus());
                    }}
                  >
                    <Pencil size={14} strokeWidth={1.75} />
                    Rename file
                  </DropdownMenu.Item>
                  {onOpenToSide ? (
                    <DropdownMenu.Item
                      className="copper-menu-item copper-menu-item-with-icon"
                      disabled={!canOpenToSide}
                      onSelect={() => {
                        movedToSide.current = true;
                        onOpenToSide();
                      }}
                    >
                      <Columns2 size={14} strokeWidth={1.75} />
                      Open to the side
                    </DropdownMenu.Item>
                  ) : null}
                  {vaultId && path && !isTaskSourcePath(path) ? (
                    <DropdownMenu.Sub>
                      <DropdownMenu.SubTrigger className="copper-menu-item copper-menu-item-with-icon">
                        <FolderInput size={14} strokeWidth={1.75} />
                        Move, copy or open
                        <ChevronRight
                          className="copper-menu-chevron"
                          size={13}
                        />
                      </DropdownMenu.SubTrigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.SubContent className="copper-menu">
                          {placeItems(vaultId, path, false, locks).map(
                            ({ label, run }) => (
                              <DropdownMenu.Item
                                key={label}
                                className="copper-menu-item"
                                onSelect={() =>
                                  run(() => menuTrigger.current?.focus())
                                }
                              >
                                {label}
                              </DropdownMenu.Item>
                            ),
                          )}
                        </DropdownMenu.SubContent>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Sub>
                  ) : null}
                  {markdown ? (
                    <DropdownMenu.Item
                      className="copper-menu-item copper-menu-item-with-icon"
                      onSelect={() => runCommand("read-aloud")}
                    >
                      <Volume2 size={14} strokeWidth={1.75} />
                      Read aloud
                    </DropdownMenu.Item>
                  ) : null}
                  {vaultId && path
                    ? readingMenuItems(vaultId, path).map(({ label, run }) => (
                        <DropdownMenu.Item
                          key={label}
                          className="copper-menu-item copper-menu-item-with-icon"
                          onSelect={run}
                        >
                          <BookMarked size={14} strokeWidth={1.75} />
                          {label}
                        </DropdownMenu.Item>
                      ))
                    : null}
                  {split && onClosePane ? (
                    <DropdownMenu.Item
                      className="copper-menu-item copper-menu-item-with-icon"
                      onSelect={onClosePane}
                    >
                      <X size={14} strokeWidth={1.75} />
                      Close pane
                    </DropdownMenu.Item>
                  ) : null}
                  {split && onCloseSplit ? (
                    <DropdownMenu.Item
                      className="copper-menu-item copper-menu-item-with-icon"
                      onSelect={onCloseSplit}
                    >
                      <PanelRightClose size={14} strokeWidth={1.75} />
                      Close split
                    </DropdownMenu.Item>
                  ) : null}
                  {assistantReady &&
                  path &&
                  (markdown || fileKind === "pdf") ? (
                    <>
                      <DropdownMenu.Item
                        className="copper-menu-item copper-menu-item-with-icon"
                        onSelect={() =>
                          openAssistant({ kind: "summary", path })
                        }
                      >
                        <Sparkles size={14} strokeWidth={1.75} />
                        Summarize…
                      </DropdownMenu.Item>
                      {markdown ? (
                        <>
                          {(
                            [
                              ["ask", "Ask your notes…"],
                              ["ideas", "Think further…"],
                              ["draft", "Write a draft…"],
                              ["edit", "Edit this note…"],
                            ] as const
                          ).map(([kind, label]) => (
                            <DropdownMenu.Item
                              key={kind}
                              className="copper-menu-item copper-menu-item-with-icon"
                              onSelect={() => openAssistant({ kind, path })}
                            >
                              <Sparkles size={14} strokeWidth={1.75} />
                              {label}
                            </DropdownMenu.Item>
                          ))}
                          <DropdownMenu.Item
                            className="copper-menu-item copper-menu-item-with-icon"
                            onSelect={() =>
                              openAssistant({ kind: "organize", path })
                            }
                          >
                            <Sparkles size={14} strokeWidth={1.75} />
                            Suggest tags, folder and issues…
                          </DropdownMenu.Item>
                          <DropdownMenu.Item
                            className="copper-menu-item copper-menu-item-with-icon"
                            onSelect={() =>
                              openAssistant({ kind: "links", path })
                            }
                          >
                            <Sparkles size={14} strokeWidth={1.75} />
                            Summarize web links…
                          </DropdownMenu.Item>
                        </>
                      ) : null}
                    </>
                  ) : null}
                  {onOpenInTasks ? (
                    <DropdownMenu.Item
                      className="copper-menu-item copper-menu-item-with-icon"
                      onSelect={onOpenInTasks}
                    >
                      <SquareKanban size={14} strokeWidth={1.75} />
                      Open in Tasks
                    </DropdownMenu.Item>
                  ) : null}
                  {markdown ? (
                    <>
                      <DropdownMenu.Item
                        className="copper-menu-item copper-menu-item-with-icon"
                        onSelect={() => {
                          onDocumentInteraction?.();
                          onToggleSource?.();
                        }}
                      >
                        <Code2 size={14} strokeWidth={1.75} />
                        {livePreviewEnabled ? "Show source" : "Live preview"}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item
                        className="copper-menu-item copper-menu-item-with-icon"
                        onSelect={toggleSidePreview}
                      >
                        <Columns2 size={14} strokeWidth={1.75} />
                        Markdown and result side by side
                      </DropdownMenu.Item>
                      <DropdownMenu.Item
                        className="copper-menu-item copper-menu-item-with-icon"
                        onSelect={() => {
                          movedToSide.current = true;
                          requestNoteCheck();
                        }}
                      >
                        <ListChecks size={14} strokeWidth={1.75} />
                        Check note
                      </DropdownMenu.Item>
                      <DropdownMenu.Item
                        className="copper-menu-item copper-menu-item-with-icon"
                        onSelect={() => setTypographyOpen(true)}
                      >
                        <Type size={14} strokeWidth={1.75} />
                        Editor settings…
                      </DropdownMenu.Item>
                      <FormatBarItem />
                      <DropdownMenu.Item
                        className="copper-menu-item copper-menu-item-with-icon"
                        onSelect={() => {
                          onDocumentInteraction?.();
                          if (reading) onRead?.();
                          // Focus goes to the note, not back to this menu.
                          movedToSide.current = true;
                          setQuietMode(true);
                        }}
                      >
                        <PenLine size={14} strokeWidth={1.75} />
                        Quiet writing
                      </DropdownMenu.Item>
                      {vaultId && path && !archived ? (
                        <DropCapItem vaultId={vaultId} path={path} />
                      ) : null}
                      {vaultId &&
                      path &&
                      !archived &&
                      !isTaskSourcePath(path) ? (
                        <ReviewItem vaultId={vaultId} path={path} />
                      ) : null}
                      {path ? (
                        <DropdownMenu.Item
                          className="copper-menu-item copper-menu-item-with-icon"
                          onSelect={() => showNoteHistory(path)}
                        >
                          <History size={14} strokeWidth={1.75} />
                          Version history…
                        </DropdownMenu.Item>
                      ) : null}
                      {onExport ? (
                        <>
                          <DropdownMenu.Separator className="copper-menu-separator" />
                          <DropdownMenu.Item
                            className="copper-menu-item copper-menu-item-with-icon"
                            disabled={exportBusy}
                            onSelect={() => onExport("pdf")}
                          >
                            <FileDown size={14} strokeWidth={1.75} />
                            Export as PDF…
                          </DropdownMenu.Item>
                          <DropdownMenu.Item
                            className="copper-menu-item copper-menu-item-with-icon"
                            disabled={exportBusy}
                            onSelect={() => onExport("html")}
                          >
                            <FileCode2 size={14} strokeWidth={1.75} />
                            Export as HTML…
                          </DropdownMenu.Item>
                          {path ? (
                            <DropdownMenu.Item
                              className="copper-menu-item copper-menu-item-with-icon"
                              onSelect={() =>
                                requestApp("export-notes", {
                                  title: fileStem(path),
                                  parts: [{ path, label: fileStem(path) }],
                                  onReturnFocus: () =>
                                    menuTrigger.current?.focus(),
                                })
                              }
                            >
                              <FileOutput size={14} strokeWidth={1.75} />
                              Word, ePub and styles…
                            </DropdownMenu.Item>
                          ) : null}
                          <DropdownMenu.Separator className="copper-menu-separator" />
                        </>
                      ) : null}
                      <DropdownMenu.Item
                        className="copper-menu-item copper-menu-item-with-icon"
                        onSelect={() => {
                          onDocumentInteraction?.();
                          if (archived) onRestore?.();
                          else onArchive?.();
                        }}
                      >
                        {archived ? (
                          <ArchiveRestore size={14} strokeWidth={1.75} />
                        ) : (
                          <Archive size={14} strokeWidth={1.75} />
                        )}
                        {archived ? "Restore from Archive" : "Archive"}
                      </DropdownMenu.Item>
                    </>
                  ) : null}
                  <DropdownMenu.Separator className="copper-menu-separator" />
                  <DropdownMenu.Item
                    className="copper-menu-item copper-menu-item-with-icon copper-menu-item-danger"
                    onSelect={() => {
                      onDocumentInteraction?.();
                      onTrash?.();
                    }}
                  >
                    <Trash2 size={14} strokeWidth={1.75} />
                    Move to Trash…
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            {showProperties ? (
              <>
                <span className="copper-header-divider" aria-hidden="true" />
                <Tooltip content="Show properties">
                  <IconButton label="Show properties" onClick={onToggleRight}>
                    <PanelRight size={16} strokeWidth={1.75} />
                  </IconButton>
                </Tooltip>
              </>
            ) : null}
          </>
        }
      />
      <SettingsDialog
        title="Note appearance"
        description="Choose how your notes look in Copper."
        open={typographyOpen}
        onOpenChange={setTypographyOpen}
        onReturnFocus={() => menuTrigger.current?.focus()}
      >
        <EditorTypographyControls />
      </SettingsDialog>
      {exportMessage ? (
        <div
          className="copper-export-message"
          data-tone={exportMessage.tone}
          role={exportMessage.tone === "error" ? "alert" : "status"}
        >
          <span>{exportMessage.text}</span>
          {onDismissExportMessage ? (
            <button type="button" onClick={onDismissExportMessage}>
              Dismiss
            </button>
          ) : null}
        </div>
      ) : null}
      <div
        className="copper-scroll"
        data-drop-zone={dropZone ?? undefined}
        onPointerDownCapture={onDocumentInteraction}
        onFocusCapture={onDocumentInteraction}
        onDragOver={(event) => {
          if (!acceptsTab(event)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setDropZone(
            editorDropZone(
              event.clientX,
              event.currentTarget.getBoundingClientRect(),
              canAddPane,
            ),
          );
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setDropZone(null);
        }}
        onDrop={(event) => {
          setDropZone(null);
          if (!acceptsTab(event)) return;
          event.preventDefault();
          const dropped = event.dataTransfer.getData(NOTE_TAB_DRAG_TYPE);
          if (dropped)
            onDropTabOnEditor?.(
              dropped,
              editorDropZone(
                event.clientX,
                event.currentTarget.getBoundingClientRect(),
                canAddPane,
              ),
            );
        }}
      >
        {path ? (
          <DocumentTitle
            key={path}
            path={path}
            onRename={locked ? undefined : onRename}
            buttonRef={titleButton}
            folderStyles={folderStyles}
            onOpenFolder={onOpenFolder}
            compact={titleInNote}
          />
        ) : null}
        {children ?? (
          <div className="copper-empty">Select a file to start working.</div>
        )}
      </div>
    </section>
  );
}

function SaveIndicator({ status }: { status: keyof typeof SAVE_CHROME }) {
  const details = SAVE_CHROME[status];
  const Icon = details.icon;
  return (
    <span
      className={`copper-save-indicator ${details.className}`}
      aria-live="polite"
      title={details.label}
    >
      <Icon size={15} strokeWidth={1.75} />
      <span className="sr-only">{details.label}</span>
    </span>
  );
}
