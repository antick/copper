import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ArrowRightLeft, Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  NoteContextMenu,
  type NoteFileActions,
} from "@/features/file-tree/note-context-menu";
import { fieldLabel, NoteField } from "@/features/note-views/note-field";
import { groupNotes, type NoteRecord } from "@/lib/copper/note-views";
import { pillTone } from "@/lib/pills";

const PAGE = 100;

interface BoardActions {
  groupBy: string;
  movable: boolean;
  onOpen: (path: string) => void;
  onPin: (path: string) => void;
  onMove: (path: string, value: string) => void;
  onNewNote?: (value: string) => void;
  fileActions?: NoteFileActions;
}

function CardBody({ note, groupBy }: { note: NoteRecord; groupBy: string }) {
  return (
    <>
      <strong>{note.title}</strong>
      <span className="copper-note-card-fields">
        {["date", "tags"]
          .filter((property) => property !== groupBy)
          .map((property) => (
            <span key={property}>
              <NoteField note={note} property={property} />
            </span>
          ))}
      </span>
    </>
  );
}

function BoardCard({
  note,
  column,
  columns,
  actions,
}: {
  note: NoteRecord;
  column: string;
  columns: readonly string[];
  actions: BoardActions;
}) {
  const drag = useDraggable({
    id: note.path,
    disabled: !actions.movable,
    data: { column },
  });
  return (
    <li
      ref={drag.setNodeRef}
      className="copper-note-card"
      data-dragging={drag.isDragging || undefined}
      {...drag.listeners}
    >
      <NoteContextMenu
        path={note.path}
        actions={actions.fileActions}
        onPin={actions.onPin}
      >
        <button
          type="button"
          className="copper-note-card-open"
          title={note.path}
          onClick={(event) =>
            event.metaKey || event.ctrlKey
              ? actions.onPin(note.path)
              : actions.onOpen(note.path)
          }
        >
          <CardBody note={note} groupBy={actions.groupBy} />
        </button>
      </NoteContextMenu>
      {actions.movable && columns.length > 1 ? (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className="copper-note-card-move"
              aria-label={`Move ${note.title}`}
              title="Move to…"
              onPointerDown={(event) => event.stopPropagation()}
            >
              <ArrowRightLeft size={13} aria-hidden />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="copper-menu" align="end">
              {columns
                .filter((value) => value !== column)
                .map((value) => (
                  <DropdownMenu.Item
                    key={value}
                    className="copper-menu-item"
                    onSelect={() => actions.onMove(note.path, value)}
                  >
                    {value || `No ${fieldLabel(actions.groupBy).toLowerCase()}`}
                  </DropdownMenu.Item>
                ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      ) : null}
    </li>
  );
}

function BoardColumn({
  value,
  notes,
  columns,
  actions,
}: {
  value: string;
  notes: readonly NoteRecord[];
  columns: readonly string[];
  actions: BoardActions;
}) {
  const [limit, setLimit] = useState(PAGE);
  const drop = useDroppable({ id: `column:${value}`, data: { value } });
  const label = value || `No ${fieldLabel(actions.groupBy).toLowerCase()}`;
  const tone = pillTone(value);
  return (
    <section
      ref={drop.setNodeRef}
      className="copper-note-column"
      aria-label={label}
      data-over={drop.isOver || undefined}
    >
      <h3>
        <span
          className="copper-chip"
          style={value ? { background: tone.bg, color: tone.fg } : undefined}
        >
          {label}
        </span>
        <span>{notes.length}</span>
      </h3>
      <ul>
        {notes.slice(0, limit).map((note) => (
          <BoardCard
            key={note.path}
            note={note}
            column={value}
            columns={columns}
            actions={actions}
          />
        ))}
      </ul>
      {notes.length > limit ? (
        <button
          type="button"
          className="copper-text-button"
          onClick={() => setLimit(limit + PAGE)}
        >
          Show more
        </button>
      ) : null}
      {actions.onNewNote ? (
        <button
          type="button"
          className="copper-note-view-new"
          aria-label={`New note in ${label}`}
          onClick={() => actions.onNewNote?.(value)}
        >
          <Plus size={13} aria-hidden /> New note
        </button>
      ) : null}
    </section>
  );
}

/** Notes in columns by one property. Dropping a card changes the property. */
export function NoteBoard({
  notes,
  ...actions
}: { notes: readonly NoteRecord[] } & BoardActions) {
  const { groupBy, onMove } = actions;
  // A column stays after its last card leaves, so the card can go back.
  const seen = useRef({ groupBy, values: new Set<string>() });
  const groups = useMemo(() => {
    if (seen.current.groupBy !== groupBy)
      seen.current = { groupBy, values: new Set() };
    const found = groupNotes(notes, groupBy, seen.current.values);
    for (const { value } of found) if (value) seen.current.values.add(value);
    return found;
  }, [notes, groupBy]);
  const columns = groups.map(({ value }) => value);
  const [dragged, setDragged] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );
  const card = notes.find((note) => note.path === dragged);
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={({ active }) => setDragged(String(active.id))}
      onDragCancel={() => setDragged(null)}
      onDragEnd={({ active, over }) => {
        setDragged(null);
        const value = over?.data.current?.value;
        if (typeof value === "string" && value !== active.data.current?.column)
          onMove(String(active.id), value);
      }}
    >
      <div className="copper-note-view-scroll copper-note-board">
        {groups.map((group) => (
          <BoardColumn
            key={group.value}
            value={group.value}
            notes={group.notes}
            columns={columns}
            actions={actions}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {card ? (
          <div className="copper-note-card copper-note-card-open">
            <CardBody note={card} groupBy={groupBy} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
