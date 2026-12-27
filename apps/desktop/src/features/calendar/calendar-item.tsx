import {
  BookOpenText,
  CalendarDays,
  CircleDashed,
  Repeat,
  SquareCheck,
  Timer,
} from "lucide-react";
import type { DragEvent, KeyboardEvent } from "react";
import { colorForText } from "@/features/calendar/calendar-color";
import {
  type CalendarItem,
  canMove,
  clockOf,
  type ItemKind,
  KIND_LABELS,
} from "@/features/calendar/items";
import { isWholeDay, moveTime } from "../../../shared/calendar";

export const ITEM_DRAG = "application/x-copper-calendar-item";

export const KIND_ICONS: Record<ItemKind, typeof CalendarDays> = {
  event: CalendarDays,
  issue: CircleDashed,
  todo: SquareCheck,
  block: Timer,
  journal: BookOpenText,
};

/** Finds the item that was dropped, the day of its part and where it was held. */
export function droppedItem(event: DragEvent, items: readonly CalendarItem[]) {
  try {
    const { key, day, held } = JSON.parse(
      event.dataTransfer.getData(ITEM_DRAG),
    ) as { key: string; day: string; held: number };
    const item = items.find((one) => one.key === key);
    return item ? { item, day, held } : null;
  } catch {
    return null;
  }
}

/** One thing in the calendar. Drag it, or move it with Alt and the arrows. */
export function CalendarItemButton({
  item,
  day,
  onOpen,
  onMove,
  showEnd,
}: {
  item: CalendarItem;
  /** The day it is shown on. */
  day: string;
  onOpen: (item: CalendarItem) => void;
  onMove: (item: CalendarItem, target: string) => void;
  showEnd?: boolean;
}) {
  const Icon = KIND_ICONS[item.kind];
  const whole = isWholeDay(item.start);
  const movable = canMove(item);
  function onKeyDown(event: KeyboardEvent) {
    if (!event.altKey || !movable) return;
    const days = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ...(whole || !showEnd ? { ArrowUp: -7, ArrowDown: 7 } : {}),
    }[event.key as "ArrowLeft"];
    const minutes =
      !whole && showEnd
        ? { ArrowUp: -15, ArrowDown: 15 }[event.key as "ArrowUp"]
        : undefined;
    if (days === undefined && minutes === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    onMove(item, moveTime(item.start, minutes ?? (days ?? 0) * 1440));
  }
  return (
    <button
      type="button"
      className="copper-calendar-item"
      data-kind={item.kind}
      data-done={item.done || undefined}
      data-whole={whole || undefined}
      data-item={item.key}
      style={
        item.kind === "event"
          ? {
              ["--item-bg" as string]: `var(--pill-${colorForText(item.event.file)}-bg)`,
              ["--item-fg" as string]: `var(--pill-${colorForText(item.event.file)}-fg)`,
            }
          : undefined
      }
      draggable={movable}
      onDragStart={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData(
          ITEM_DRAG,
          JSON.stringify({ key: item.key, day, held: event.clientY - box.top }),
        );
      }}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(item);
      }}
      aria-label={`${KIND_LABELS[item.kind].replace(/s$/, "")}: ${item.title}${
        whole ? "" : `, ${clockOf(item.start)} to ${clockOf(item.end)}`
      }${item.done ? ", done" : ""}`}
      title={item.title}
    >
      {item.kind === "event" ? null : (
        <Icon size={12} strokeWidth={1.9} aria-hidden />
      )}
      <span className="copper-calendar-item-title">{item.title}</span>
      {item.kind === "event" && item.event.occurrence ? (
        <Repeat size={10} aria-hidden />
      ) : null}
      {whole || !item.start.startsWith(day) ? null : (
        <time dateTime={item.start}>
          {clockOf(item.start)}
          {showEnd ? ` – ${clockOf(item.end)}` : ""}
        </time>
      )}
    </button>
  );
}
