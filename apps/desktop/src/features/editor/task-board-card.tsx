import type { EditorView } from "@codemirror/view";
import {
  type CollisionDetection,
  closestCenter,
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
import { Code, Columns3, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  type EditorBoard,
  removeBoard,
  showBoardSource,
  writeBoardText,
} from "@/features/editor/extensions/task-boards";
import {
  addColumn,
  addTask,
  type BoardTask,
  editTask,
  moveColumn,
  moveTask,
  parseBoard,
  removeColumn,
  renameColumn,
  type TaskBoard,
  writeBoard,
} from "../../../shared/task-board";
import "./task-board.css";

/** The place a card is dropped: before a card, or at the end of a column. */
interface Place {
  column: number;
  task?: number;
}

/** Cards win over the column behind them. */
const nearestPlace: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  const card = under.find(({ id }) => String(id).startsWith("card:"));
  if (card) return [card];
  return under.length ? under : closestCenter(args);
};

/** A field that saves on Enter or when it loses focus. Escape cancels. */
function InlineField({
  label,
  initial = "",
  placeholder,
  onDone,
  keepOpen = false,
}: {
  label: string;
  initial?: string;
  placeholder?: string;
  /** Null means canceled. `open` says the field stays for another value. */
  onDone: (value: string | null, open: boolean) => void;
  /** Enter saves and starts the next one. */
  keepOpen?: boolean;
}) {
  const [value, setValue] = useState(initial);
  const finished = useRef(false);
  const finish = (result: string | null) => {
    if (finished.current) return;
    finished.current = true;
    onDone(result, false);
  };
  return (
    <textarea
      autoFocus
      rows={1}
      className="copper-task-board-field"
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => finish(value)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") {
          event.preventDefault();
          if (keepOpen && value.trim()) {
            onDone(value, true);
            setValue("");
          } else finish(value);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(null);
        }
      }}
    />
  );
}

/** Shows a task's text without its Markdown marks, and a last note as a label. */
export function taskLabel(text: string): { text: string; note?: string } {
  const plain = text
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, note, label) =>
      String(label ?? note),
    )
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|`)(.+?)\1/g, "$2")
    .replace(/(^|\s)[*_]([^*_]+)[*_](?=\s|$)/g, "$1$2");
  const match = /^(.+?)\s+\(([^()]{1,24})\)$/.exec(plain);
  return match ? { text: match[1], note: match[2] } : { text: plain };
}

function TaskFace({ task }: { task: BoardTask }) {
  const { text, note } = taskLabel(task.text);
  return (
    <span className="copper-task-board-text" data-done={task.done || undefined}>
      {text || "Empty task"}
      {note ? <span className="copper-chip">{note}</span> : null}
    </span>
  );
}

const filled = (lines: readonly string[]) =>
  lines.filter((line) => line.trim()).length;
const countOf = (lines: number, kind = "") =>
  `${lines} ${kind}${lines === 1 ? "line" : "lines"}`;

/** Says that the note has lines here that the board doesn't show. */
function HiddenLines({
  lines,
  place,
  onShow,
}: {
  lines: readonly string[];
  /** Where they are, for screen readers. */
  place: string;
  onShow: () => void;
}) {
  const count = filled(lines);
  if (!count) return null;
  const label = countOf(count, "more ");
  return (
    <button
      type="button"
      className="copper-task-board-hidden"
      aria-label={`${label} ${place}, show as Markdown`}
      title={lines.join("\n")}
      onClick={onShow}
    >
      {label}
    </button>
  );
}

function Card({
  board,
  column,
  index,
  readOnly,
  editing,
  onEdit,
  onChange,
  onSource,
}: {
  board: TaskBoard;
  column: number;
  index: number;
  readOnly: boolean;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onChange: (board: TaskBoard) => void;
  onSource: () => void;
}) {
  const task = board.columns[column].tasks[index];
  const { text } = taskLabel(task.text);
  const hidden = filled(task.rest);
  const place: Place = { column, task: index };
  const drag = useDraggable({
    id: `${column}:${index}`,
    data: place,
    disabled: readOnly || editing,
  });
  const drop = useDroppable({ id: `card:${column}:${index}`, data: place });
  const move = (to: Place) =>
    onChange(moveTask(board, { column, task: index }, to));
  return (
    <li
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      className="copper-task-board-card"
      data-dragging={drag.isDragging || undefined}
      data-over={(drop.isOver && !drag.isDragging) || undefined}
      {...drag.listeners}
    >
      <input
        type="checkbox"
        aria-label={text}
        checked={task.done}
        disabled={readOnly}
        onPointerDown={(event) => event.stopPropagation()}
        onChange={(event) =>
          onChange(
            editTask(board, column, index, { done: event.target.checked }),
          )
        }
      />
      {editing ? (
        <InlineField
          label="Task"
          initial={task.text}
          onDone={(value) => {
            onEdit(false);
            // Lines below the task go only when the user asks for that.
            if (value === null || (hidden && !value.trim())) return;
            if (value.trim() !== task.text)
              onChange(editTask(board, column, index, { text: value }));
          }}
        />
      ) : (
        <div className="copper-task-board-main">
          <button
            type="button"
            className="copper-task-board-open"
            disabled={readOnly}
            onClick={() => onEdit(true)}
          >
            <TaskFace task={task} />
          </button>
          <HiddenLines
            lines={task.rest}
            place={`below ${text}`}
            onShow={onSource}
          />
        </div>
      )}
      {readOnly || editing ? null : (
        <Menu label={`Actions for ${text}`}>
          {board.columns.map((target, at) =>
            at === column ? null : (
              <Item
                // Columns have no identity besides their place.
                // biome-ignore lint/suspicious/noArrayIndexKey: columns keep their place
                key={at}
                onSelect={() => move({ column: at })}
              >
                Move to {target.title || "untitled column"}
              </Item>
            ),
          )}
          <Item
            disabled={index === 0}
            onSelect={() => move({ column, task: index - 1 })}
          >
            Move up
          </Item>
          <Item
            disabled={index === board.columns[column].tasks.length - 1}
            onSelect={() => move({ column, task: index + 2 })}
          >
            Move down
          </Item>
          <DropdownMenu.Separator className="copper-menu-separator" />
          <Item
            danger
            onSelect={() =>
              onChange(editTask(board, column, index, { text: "" }))
            }
          >
            {hidden
              ? `Delete task and ${countOf(hidden)} below it`
              : "Delete task"}
          </Item>
        </Menu>
      )}
    </li>
  );
}

function Menu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="copper-task-board-more"
          aria-label={label}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <MoreHorizontal size={14} aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="copper-menu" align="end">
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function Item({
  children,
  onSelect,
  disabled,
  danger,
}: {
  children: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <DropdownMenu.Item
      className={`copper-menu-item${danger ? " copper-menu-item-danger" : ""}`}
      disabled={disabled}
      onSelect={onSelect}
    >
      {children}
    </DropdownMenu.Item>
  );
}

function Column({
  board,
  index,
  readOnly,
  editing,
  onEdit,
  onChange,
  onSource,
}: {
  board: TaskBoard;
  index: number;
  readOnly: boolean;
  /** The field that is open in this column. */
  editing: string | null;
  onEdit: (field: string | null) => void;
  onChange: (board: TaskBoard) => void;
  onSource: () => void;
}) {
  const column = board.columns[index];
  const drop = useDroppable({
    id: `column:${index}`,
    data: { column: index } satisfies Place,
  });
  const title = column.title || "Untitled column";
  const hidden =
    filled(column.rest) +
    column.tasks.reduce((sum, task) => sum + filled(task.rest), 0);
  const contents = [
    ...(column.tasks.length ? ["its tasks"] : []),
    ...(hidden ? [countOf(hidden, "more ")] : []),
  ].join(" and ");
  return (
    <section
      ref={drop.setNodeRef}
      className="copper-task-board-column"
      aria-label={title}
      data-over={drop.isOver || undefined}
    >
      <header>
        {editing === "title" ? (
          <InlineField
            label="Column name"
            initial={column.title}
            onDone={(value) => {
              onEdit(null);
              if (value !== null) onChange(renameColumn(board, index, value));
            }}
          />
        ) : (
          <>
            <strong>{title}</strong>
            <span>{column.tasks.length}</span>
            {readOnly ? null : (
              <Menu label={`Actions for ${title}`}>
                <Item onSelect={() => window.setTimeout(() => onEdit("title"))}>
                  Rename
                </Item>
                <Item
                  disabled={index === 0}
                  onSelect={() => onChange(moveColumn(board, index, index - 1))}
                >
                  Move left
                </Item>
                <Item
                  disabled={index === board.columns.length - 1}
                  onSelect={() => onChange(moveColumn(board, index, index + 1))}
                >
                  Move right
                </Item>
                <DropdownMenu.Separator className="copper-menu-separator" />
                <Item
                  danger
                  onSelect={() => onChange(removeColumn(board, index))}
                >
                  {contents
                    ? `Delete column with ${contents}`
                    : "Delete column"}
                </Item>
              </Menu>
            )}
          </>
        )}
      </header>
      <HiddenLines
        lines={column.rest}
        place={`in ${title}`}
        onShow={onSource}
      />
      <ul>
        {column.tasks.map((task, at) => (
          <Card
            // Tasks have no identity besides their place and text.
            // biome-ignore lint/suspicious/noArrayIndexKey: tasks keep their place
            key={`${at}:${task.text}`}
            board={board}
            column={index}
            index={at}
            readOnly={readOnly}
            editing={editing === `task:${at}`}
            onEdit={(open) => onEdit(open ? `task:${at}` : null)}
            onChange={onChange}
            onSource={onSource}
          />
        ))}
      </ul>
      {readOnly ? null : editing === "new" ? (
        <InlineField
          label={`New task in ${title}`}
          placeholder="Task, then Enter"
          keepOpen
          onDone={(value, open) => {
            if (!open) onEdit(null);
            if (value) onChange(addTask(board, index, value));
          }}
        />
      ) : (
        <button
          type="button"
          className="copper-task-board-add"
          aria-label={`Add task to ${title}`}
          onClick={() => onEdit("new")}
        >
          <Plus size={13} aria-hidden /> Add task
        </button>
      )}
    </section>
  );
}

/** A checklist in a note, drawn as columns of cards. */
export function TaskBoardCard({
  view,
  board: place,
}: {
  view: EditorView;
  board: EditorBoard;
}) {
  const { container, source } = place;
  const board = useMemo(() => parseBoard(place.text), [place.text]);
  const [editing, setEditing] = useState<string | null>(null);
  const [dragged, setDragged] = useState<Place | null>(null);
  const { readOnly } = view.state;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );
  const change = (next: TaskBoard) => {
    if (next !== board) writeBoardText(view, container, writeBoard(next));
  };
  const showSource = () => showBoardSource(view, container, true);
  // The editor measures lines by itself, but not what React draws in one.
  useEffect(() => {
    view.requestMeasure();
  });

  const card =
    dragged?.task === undefined
      ? undefined
      : board.columns[dragged.column]?.tasks[dragged.task];
  return createPortal(
    source ? (
      <div className="copper-task-board-source">
        <span>Task board as Markdown</span>
        <button
          type="button"
          onClick={() => showBoardSource(view, container, false)}
        >
          <Columns3 size={13} aria-hidden /> Show as board
        </button>
      </div>
    ) : (
      <section className="copper-task-board" aria-label="Task board">
        <HiddenLines
          lines={board.rest}
          place="above the columns"
          onShow={showSource}
        />
        <DndContext
          sensors={sensors}
          collisionDetection={nearestPlace}
          onDragStart={({ active }) =>
            setDragged((active.data.current as Place | undefined) ?? null)
          }
          onDragCancel={() => setDragged(null)}
          onDragEnd={({ active, over }) => {
            setDragged(null);
            const from = active.data.current as Place | undefined;
            const to = over?.data.current as Place | undefined;
            if (from?.task === undefined || !to) return;
            change(
              moveTask(board, { column: from.column, task: from.task }, to),
            );
            // Undo works right away.
            view.focus();
          }}
        >
          <div className="copper-task-board-columns">
            {board.columns.map((_, index) => (
              <Column
                // biome-ignore lint/suspicious/noArrayIndexKey: columns keep their place
                key={index}
                board={board}
                index={index}
                readOnly={readOnly}
                editing={
                  editing?.startsWith(`${index}/`)
                    ? editing.slice(`${index}/`.length)
                    : null
                }
                onEdit={(field) =>
                  setEditing(field === null ? null : `${index}/${field}`)
                }
                onChange={change}
                onSource={showSource}
              />
            ))}
          </div>
          {createPortal(
            <DragOverlay dropAnimation={null} zIndex={80}>
              {card ? (
                <div className="copper-task-board-card copper-task-board-drag">
                  <input type="checkbox" checked={card.done} readOnly />
                  <TaskFace task={card} />
                </div>
              ) : null}
            </DragOverlay>,
            document.body,
          )}
        </DndContext>
        {readOnly ? null : (
          <footer>
            {editing === "column" ? (
              <InlineField
                label="New column"
                placeholder="Column name, then Enter"
                onDone={(value) => {
                  setEditing(null);
                  if (value) change(addColumn(board, value));
                }}
              />
            ) : (
              <button type="button" onClick={() => setEditing("column")}>
                <Plus size={13} aria-hidden /> Add column
              </button>
            )}
            <button type="button" onClick={showSource}>
              <Code size={13} aria-hidden /> Edit as Markdown
            </button>
            <button type="button" onClick={() => removeBoard(view, container)}>
              <Trash2 size={13} aria-hidden /> Delete board
            </button>
          </footer>
        )}
      </section>
    ),
    container,
  );
}
