import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  BookMarked,
  FilePlus2,
  FolderPlus,
  Globe,
  ListTodo,
  NotepadText,
  Plus,
  Repeat2,
  Star,
  StickyNote,
  Table2,
  Waypoints,
} from "lucide-react";
import { type ComponentProps, useRef } from "react";
import { MAP_NAV } from "@/components/shell/note-pages";
import { TitleRegion } from "@/components/shell/title-region";
import { useFileNameDialog } from "@/features/file-tree/file-name-dialog";
import { childPath } from "@/features/file-tree/file-names";
import { FileTree } from "@/features/file-tree/file-tree";
import { useFileMutations } from "@/features/file-tree/mutations";
import {
  NoteContextMenu,
  type NoteFileActions,
} from "@/features/file-tree/note-context-menu";
import { useVaultTree } from "@/features/file-tree/queries";
import type { FileTreeNode } from "@/features/file-tree/types";
import { READING_NAV, useReadingItems } from "@/features/library/reading-list";
import { TODOS_NAV, useNoteTodos } from "@/features/note-todos/queries";
import { REVIEW_NAV, useDueCount } from "@/features/review/queries";
import { useNoteList } from "@/features/search/queries";
import { SavedSearchNavList } from "@/features/search/saved-search-nav-list";
import type { SavedSearchesModel } from "@/features/search/use-saved-searches";
import { useSettings } from "@/features/settings/settings-provider";
import { TagSection } from "@/features/tags/tag-section";
import { withoutTemplates } from "@/features/templates/template";
import type { SavedSearch } from "@/lib/copper/saved-searches";
import type { SearchHit } from "@/lib/copper/search";
import { fileName } from "@/lib/paths";

const NAV = [
  { id: "all", label: "All Notes", icon: StickyNote },
  { id: "favorites", label: "Favorites", icon: Star },
  { id: TODOS_NAV, label: "To-dos", icon: ListTodo },
  { id: READING_NAV, label: "Reading list", icon: BookMarked },
  { id: REVIEW_NAV, label: "To review", icon: Repeat2 },
  { id: MAP_NAV, label: "Map", icon: Waypoints },
] as const;

type FolderLookProps = Pick<
  ComponentProps<typeof FileTree>,
  | "folderStyles"
  | "onFolderStyle"
  | "onShowCards"
  | "hiddenFolders"
  | "onHideFolder"
  | "onLinksUpdated"
  | "onPathRenamed"
  | "onPathRemoved"
>;

export function LeftSidebar({
  selectedNav = "all",
  onSelectNav,
  vaultId,
  selectedPath,
  onSelectPath,
  platform,
  leftCollapsed,
  onToggleLeft,
  favorites,
  treeMode = "tree",
  onNewNote,
  onPinFile,
  onOpenLibraryNote,
  onNewDrawing,
  onFileCreated,
  onPathRenamed,
  onPathRemoved,
  onBeforeFileOperation,
  fileActions,
  savedSearches,
  selectedSearchId,
  onOpenSavedSearch,
  onNewFromTemplate,
  onClipPage,
  onNewView,
  ...folderProps
}: {
  selectedNav?: string;
  onSelectNav?: (id: string) => void;
  vaultId?: string;
  vaultName?: string;
  selectedPath?: string;
  onSelectPath?: (path: string, kind: string) => void;
  platform?: string;
  leftCollapsed: boolean;
  onToggleLeft: () => void;
  favorites?: SearchHit[];
  treeMode?: "folders" | "tree";
  onNewNote?: () => void;
  onPinFile?: (path: string) => void;
  onOpenLibraryNote?: (path: string) => void;
  onNewDrawing?: (folder: string, kind: "canvas" | "sketch") => void;
  onFileCreated?: (path: string) => void;
  onBeforeFileOperation?: () => Promise<void>;
  fileActions?: NoteFileActions;
  savedSearches?: SavedSearchesModel;
  selectedSearchId?: string;
  onOpenSavedSearch?: (search: SavedSearch) => void;
  onNewFromTemplate?: () => void;
  onClipPage?: () => void;
  onNewView?: () => void;
} & FolderLookProps) {
  const tree = useVaultTree(vaultId);
  const mutations = useFileMutations(vaultId);
  const { requestName, nameDialog } = useFileNameDialog();
  const addButton = useRef<HTMLButtonElement>(null);
  const all = useNoteList(vaultId, "all", "");
  const todos = useNoteTodos(vaultId);
  const reviewDue = useDueCount(vaultId);
  const reading = (useReadingItems(vaultId).data ?? []).filter(
    ({ state }) => state,
  );
  const { templatesFolder } = useSettings();
  const counts: Partial<Record<string, number>> = {
    all: withoutTemplates(all.data ?? [], templatesFolder).length,
    favorites: favorites?.length ?? 0,
    [TODOS_NAV]: (todos.data ?? []).filter((todo) => !todo.done).length,
    [REVIEW_NAV]: reviewDue,
    [READING_NAV]: reading.filter(({ state }) => state !== "done").length,
  };
  const pinnedEmpty =
    !favorites?.length && !savedSearches?.pinnedSearches.length;

  return (
    <aside
      className="copper-pane copper-pane-left"
      aria-label="Vault navigation"
    >
      <TitleRegion
        platform={platform}
        label="Notes"
        leftCollapsed={leftCollapsed}
        onToggleLeft={onToggleLeft}
      />
      <div className="copper-scroll copper-left-extras">
        <ul className="copper-nav-list">
          {NAV.filter(({ id }) => {
            // Only there while a note is in review.
            if (id === REVIEW_NAV) return reviewDue !== undefined;
            // It comes with the first item, and stays while it is open.
            return id !== READING_NAV || reading.length || selectedNav === id;
          }).map((item) => {
            const Icon = item.icon;
            const count = counts[item.id];
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="copper-nav-item"
                  data-selected={selectedNav === item.id}
                  onClick={() => onSelectNav?.(item.id)}
                >
                  <Icon size={14} strokeWidth={1.75} />
                  {item.label}
                  {count === undefined ? null : (
                    <span className="copper-nav-count">{count}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="copper-section-label">Pinned</div>
        {savedSearches?.pinnedSearches.length ? (
          <SavedSearchNavList
            label="Pinned saved searches"
            searches={savedSearches.pinnedSearches}
            vaultId={vaultId}
            selectedId={selectedSearchId}
            pinnedIds={savedSearches.pinnedIds}
            onOpen={(search) => onOpenSavedSearch?.(search)}
            onAction={savedSearches.act}
            onPinnedChange={savedSearches.setPinned}
            onReorder={savedSearches.reorderPinned}
          />
        ) : null}
        <ul className="copper-nav-list">
          {pinnedEmpty ? (
            <li>
              <p className="copper-empty">Star a note to pin it here.</p>
            </li>
          ) : (
            (favorites ?? []).map((note) => (
              <li key={note.path}>
                <NoteContextMenu
                  path={note.path}
                  actions={fileActions}
                  onPin={onPinFile}
                >
                  <button
                    type="button"
                    className="copper-nav-item"
                    data-selected={selectedPath === note.path}
                    onClick={() => onSelectPath?.(note.path, "file")}
                    onDoubleClick={() => onPinFile?.(note.path)}
                  >
                    <Star size={14} strokeWidth={1.75} />
                    <span className="copper-nav-item-label">
                      {fileName(note.path)}
                    </span>
                  </button>
                </NoteContextMenu>
              </li>
            ))
          )}
        </ul>
        {savedSearches?.searches.length ? (
          <>
            <div className="copper-section-label">Saved searches</div>
            <SavedSearchNavList
              label="Saved searches"
              searches={savedSearches.searches}
              vaultId={vaultId}
              selectedId={selectedSearchId}
              pinnedIds={savedSearches.pinnedIds}
              onOpen={(search) => onOpenSavedSearch?.(search)}
              onAction={savedSearches.act}
              onPinnedChange={savedSearches.setPinned}
              onReorder={savedSearches.reorder}
            />
          </>
        ) : null}
        <TagSection vaultId={vaultId} />
        <div className="copper-section-heading">
          <div className="copper-section-label">Folders</div>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className="copper-section-add"
                aria-label="Add to Vault"
                ref={addButton}
              >
                <Plus size={14} strokeWidth={1.75} />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="copper-menu" align="end">
                <DropdownMenu.Item
                  className="copper-menu-item copper-menu-item-with-icon"
                  onSelect={onNewNote}
                >
                  <FilePlus2 size={14} strokeWidth={1.75} />
                  New note
                </DropdownMenu.Item>
                {onNewFromTemplate ? (
                  <DropdownMenu.Item
                    className="copper-menu-item copper-menu-item-with-icon"
                    onSelect={onNewFromTemplate}
                  >
                    <NotepadText size={14} strokeWidth={1.75} />
                    New note from template…
                  </DropdownMenu.Item>
                ) : null}
                {onClipPage ? (
                  <DropdownMenu.Item
                    className="copper-menu-item copper-menu-item-with-icon"
                    onSelect={onClipPage}
                  >
                    <Globe size={14} strokeWidth={1.75} />
                    Clip web page…
                  </DropdownMenu.Item>
                ) : null}
                {onNewView ? (
                  <DropdownMenu.Item
                    className="copper-menu-item copper-menu-item-with-icon"
                    onSelect={onNewView}
                  >
                    <Table2 size={14} strokeWidth={1.75} />
                    New view…
                  </DropdownMenu.Item>
                ) : null}
                <DropdownMenu.Item
                  className="copper-menu-item copper-menu-item-with-icon"
                  onSelect={() =>
                    requestName({
                      title: "New folder",
                      label: "Folder name",
                      submitLabel: "Create folder",
                      onReturnFocus: () => addButton.current?.focus(),
                      onSubmit: (name) =>
                        mutations.createFolder.mutateAsync(childPath("", name)),
                    })
                  }
                >
                  <FolderPlus size={14} strokeWidth={1.75} />
                  New folder
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
        <FolderSection
          tree={tree.data}
          pending={tree.isPending && !tree.data}
          error={tree.isError}
          selectedPath={selectedPath}
          onSelectPath={onSelectPath}
          onPinFile={onPinFile}
          onOpenLibraryNote={onOpenLibraryNote}
          onNewDrawing={onNewDrawing}
          treeMode={treeMode}
          vaultId={vaultId}
          onFileCreated={onFileCreated}
          onPathRenamed={onPathRenamed}
          onPathRemoved={onPathRemoved}
          onBeforeFileOperation={onBeforeFileOperation}
          {...folderProps}
        />
      </div>
      {nameDialog}
    </aside>
  );
}

function FolderSection({
  tree,
  pending,
  error,
  selectedPath,
  onSelectPath,
  onPinFile,
  onOpenLibraryNote,
  onNewDrawing,
  treeMode,
  vaultId,
  onFileCreated,
  onPathRenamed,
  onPathRemoved,
  onBeforeFileOperation,
  ...folderProps
}: {
  tree?: FileTreeNode;
  pending?: boolean;
  error?: boolean;
  selectedPath?: string;
  onSelectPath?: (path: string, kind: string) => void;
  onPinFile?: (path: string) => void;
  onOpenLibraryNote?: (path: string) => void;
  onNewDrawing?: (folder: string, kind: "canvas" | "sketch") => void;
  treeMode: "folders" | "tree";
  vaultId?: string;
  onFileCreated?: (path: string) => void;
  onBeforeFileOperation?: () => Promise<void>;
} & FolderLookProps) {
  if (pending) {
    return <p className="copper-empty">Loading folders…</p>;
  }
  if (error) {
    return <p className="copper-empty">Couldn’t load folders.</p>;
  }
  if (!tree) {
    return (
      <p className="copper-empty">
        Open a Vault to browse nested folders and files.
      </p>
    );
  }
  if (!tree.children?.length) {
    return <p className="copper-empty">This Vault is empty.</p>;
  }
  return (
    <FileTree
      tree={tree}
      selectedPath={selectedPath}
      onSelect={onSelectPath}
      onPinFile={onPinFile}
      onOpenLibraryNote={onOpenLibraryNote}
      onNewDrawing={onNewDrawing}
      mode={treeMode}
      vaultId={vaultId}
      onFileCreated={onFileCreated}
      onPathRenamed={onPathRenamed}
      onPathRemoved={onPathRemoved}
      onBeforeFileOperation={onBeforeFileOperation}
      {...folderProps}
    />
  );
}
