import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import "./sort-list.css";

export interface SortItem {
  id: string;
  name: string;
}

/** Rows with a handle. It is dragged, or moved with the arrow keys. */
export function SortList<Item extends SortItem>({
  label,
  items,
  onOrder,
  children,
}: {
  label: string;
  items: readonly Item[];
  onOrder: (ids: string[]) => void;
  children: (item: Item) => ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  const moved = useRef<string>(undefined);
  const [said, setSaid] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
  const ids = items.map(({ id }) => id);
  const order = ids.join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the rows have their new order
  useEffect(() => {
    if (moved.current === undefined) return;
    list.current
      ?.querySelector<HTMLElement>(`[data-handle="${quoted(moved.current)}"]`)
      ?.focus();
    moved.current = undefined;
  }, [order]);

  function move(from: number, to: number) {
    const item = items[from];
    if (!item || from === to || to < 0 || to >= items.length) return;
    onOrder(arrayMove(ids, from, to));
    setSaid(`${item.name} is number ${to + 1} of ${items.length}`);
  }
  function dragEnd({ active, over }: DragEndEvent) {
    if (over)
      move(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={dragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul ref={list} className="copper-sort-list" aria-label={label}>
          {items.map((item, at) => (
            <SortRow
              key={item.id}
              item={item}
              onStep={(by) => {
                moved.current = item.id;
                move(at, at + by);
              }}
            >
              {children(item)}
            </SortRow>
          ))}
        </ul>
      </SortableContext>
      <span className="sr-only" role="status">
        {said}
      </span>
    </DndContext>
  );
}

const quoted = (text: string) => text.replace(/["\\]/g, "\\$&");

function SortRow({
  item: { id, name },
  onStep,
  children,
}: {
  item: SortItem;
  onStep: (by: -1 | 1) => void;
  children: ReactNode;
}) {
  const sortable = useSortable({ id });
  return (
    <li
      ref={sortable.setNodeRef}
      data-dragging={sortable.isDragging || undefined}
      style={{
        transform: CSS.Translate.toString(sortable.transform),
        transition: sortable.transition,
      }}
    >
      <button
        ref={sortable.setActivatorNodeRef}
        type="button"
        className="copper-sort-handle"
        data-handle={id}
        aria-label={`Move ${name}`}
        title="Drag it, or press an arrow key"
        {...sortable.listeners}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          onStep(event.key === "ArrowUp" ? -1 : 1);
        }}
      >
        <GripVertical size={14} strokeWidth={1.75} aria-hidden />
      </button>
      {children}
    </li>
  );
}
