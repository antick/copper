import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import * as ContextMenu from "@radix-ui/react-context-menu";
import {
  ExternalLink,
  FileText,
  LayoutGrid,
  ListFilter,
  Pencil,
  Pin,
  PinOff,
  SquareKanban,
  Table2,
  Trash2,
} from "lucide-react";
import { useRef } from "react";
import { useSavedSearchNotes } from "@/features/note-views/queries";
import type { SavedSearchAction } from "@/features/search/use-saved-searches";
import type { SavedSearch } from "@/lib/copper/saved-searches";
import { SEARCH_LIMIT } from "../../../shared/search-limit";

function SavedSearchRow({
  search,
  vaultId,
  selected,
  pinned,
  onOpen,
  onAction,
  onPinnedChange,
}: {
  search: SavedSearch;
  vaultId?: string;
  selected: boolean;
  pinned: boolean;
  onOpen: () => void;
  onAction: (action: SavedSearchAction, returnFocus: () => void) => void;
  onPinnedChange: (pinned: boolean) => void;
}) {
  const sortable = useSortable({ id: search.id });
  const button = useRef<HTMLButtonElement | null>(null);
  // Shares the Vault search query key, so results refresh after indexing.
  const results = useSavedSearchNotes(vaultId, search);
  const found = results.data?.length;
  const Icon =
    search.view === "table"
      ? Table2
      : search.view === "board"
        ? SquareKanban
        : search.view === "cards"
          ? LayoutGrid
          : ListFilter;
  // The search stops at its limit, so there can be more.
  const count =
    search.query && found !== undefined && found >= SEARCH_LIMIT
      ? `${SEARCH_LIMIT}+`
      : found;
  const returnFocus = () => button.current?.focus();
  return (
    <li
      ref={sortable.setNodeRef}
      style={{
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
        opacity: sortable.isDragging ? 0.5 : undefined,
      }}
    >
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>
          <button
            ref={(node) => {
              button.current = node;
              sortable.setActivatorNodeRef(node);
            }}
            type="button"
            className="copper-nav-item"
            data-selected={selected}
            title={search.query || search.name}
            {...sortable.attributes}
            {...sortable.listeners}
            onClick={onOpen}
          >
            <Icon size={14} strokeWidth={1.75} aria-hidden />
            <span className="copper-nav-item-label">{search.name}</span>
            {count === undefined ? null : (
              <span className="copper-nav-count">{count}</span>
            )}
          </button>
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content
            className="copper-menu"
            aria-label={`Actions for ${search.name}`}
          >
            <ContextMenu.Label className="copper-menu-label">
              {search.name}
            </ContextMenu.Label>
            <ContextMenu.Item
              className="copper-menu-item copper-menu-item-with-icon"
              onSelect={onOpen}
            >
              <ExternalLink size={14} aria-hidden /> Open
            </ContextMenu.Item>
            <ContextMenu.Separator className="copper-menu-separator" />
            <ContextMenu.Item
              className="copper-menu-item copper-menu-item-with-icon"
              onSelect={() => onPinnedChange(!pinned)}
            >
              {pinned ? (
                <PinOff size={14} aria-hidden />
              ) : (
                <Pin size={14} aria-hidden />
              )}
              {pinned ? "Unpin" : "Pin"}
            </ContextMenu.Item>
            <ContextMenu.Item
              className="copper-menu-item copper-menu-item-with-icon"
              onSelect={() => onAction("rename", returnFocus)}
            >
              <Pencil size={14} aria-hidden /> Rename
            </ContextMenu.Item>
            <ContextMenu.Item
              className="copper-menu-item copper-menu-item-with-icon"
              onSelect={() => onAction("to-note", returnFocus)}
            >
              <FileText size={14} aria-hidden /> Save as note
            </ContextMenu.Item>
            <ContextMenu.Separator className="copper-menu-separator" />
            <ContextMenu.Item
              className="copper-menu-item copper-menu-item-with-icon copper-menu-item-danger"
              onSelect={() => onAction("delete", returnFocus)}
            >
              <Trash2 size={14} aria-hidden /> Delete list
            </ContextMenu.Item>
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    </li>
  );
}

export function SavedSearchNavList({
  searches,
  vaultId,
  selectedId,
  pinnedIds,
  onOpen,
  onAction,
  onPinnedChange,
  onReorder,
  label,
}: {
  searches: SavedSearch[];
  vaultId?: string;
  selectedId?: string;
  pinnedIds: readonly string[];
  onOpen: (search: SavedSearch) => void;
  onAction: (
    action: SavedSearchAction,
    search: SavedSearch,
    returnFocus: () => void,
  ) => void;
  onPinnedChange: (id: string, pinned: boolean) => void;
  onReorder: (fromId: string, toId: string) => void;
  label: string;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  function dragEnd(event: DragEndEvent) {
    const from = String(event.active.id);
    const to = event.over ? String(event.over.id) : from;
    if (from !== to) onReorder(from, to);
  }
  const pinned = new Set(pinnedIds);
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={dragEnd}
    >
      <SortableContext
        items={searches.map(({ id }) => id)}
        strategy={verticalListSortingStrategy}
      >
        <ul className="copper-nav-list" aria-label={label}>
          {searches.map((search) => (
            <SavedSearchRow
              key={search.id}
              search={search}
              vaultId={vaultId}
              selected={selectedId === search.id}
              pinned={pinned.has(search.id)}
              onOpen={() => onOpen(search)}
              onAction={(action, returnFocus) =>
                onAction(action, search, returnFocus)
              }
              onPinnedChange={(value) => onPinnedChange(search.id, value)}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
