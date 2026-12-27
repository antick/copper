import { type DragEvent, type KeyboardEvent, useRef, useState } from "react";
import {
  CalendarItemButton,
  droppedItem,
  ITEM_DRAG,
} from "@/features/calendar/calendar-item";
import {
  type CalendarItem,
  dateOfDay,
  itemsByDay,
  monthOf,
  moveMonth,
  startAfterDrag,
} from "@/features/calendar/items";
import { moveDay } from "../../../shared/calendar";

const FULL = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });
export const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });
/** What fits in a day. The rest is in the week of that day. */
const SHOWN = 4;

export function MonthView({
  day,
  today,
  items,
  onDay,
  onOpen,
  onOpenDay,
  onAdd,
  onMove,
}: {
  day: string;
  today: string;
  items: readonly CalendarItem[];
  onDay: (day: string) => void;
  onOpen: (item: CalendarItem) => void;
  onOpenDay: (day: string) => void;
  onAdd: (day: string) => void;
  onMove: (item: CalendarItem, target: string) => void;
}) {
  const days = monthOf(day);
  const perDay = itemsByDay(items, days);
  const [over, setOver] = useState("");
  const grid = useRef<HTMLTableElement>(null);
  const month = day.slice(0, 7);

  function onKeyDown(event: KeyboardEvent<HTMLElement>, at: string) {
    if (event.target !== event.currentTarget || event.altKey) return;
    const step = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    }[event.key];
    const next =
      step !== undefined
        ? moveDay(at, step)
        : event.key === "PageUp"
          ? moveMonth(at, -1)
          : event.key === "PageDown"
            ? moveMonth(at, 1)
            : undefined;
    if (next) {
      event.preventDefault();
      onDay(next);
      requestAnimationFrame(() =>
        grid.current
          ?.querySelector<HTMLElement>(`[data-day="${next}"]`)
          ?.focus(),
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      onAdd(at);
    }
  }
  const accepts = (event: DragEvent) =>
    event.dataTransfer.types.includes(ITEM_DRAG);

  return (
    <table
      ref={grid}
      className="copper-calendar-month"
      // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: arrow keys move between the days, as in any date grid
      role="grid"
      aria-label={dateOfDay(day).toLocaleDateString(undefined, {
        month: "long",
        year: "numeric",
      })}
    >
      <thead>
        <tr>
          {days.slice(0, 7).map((one) => (
            <th key={one} scope="col">
              {WEEKDAY.format(dateOfDay(one))}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: days.length / 7 }, (_, week) =>
          days.slice(week * 7, week * 7 + 7),
        ).map((week) => (
          <tr key={week[0]}>
            {week.map((one) => {
              const own = perDay.get(one) ?? [];
              const shown = own.length > SHOWN ? own.slice(0, SHOWN - 1) : own;
              return (
                <td
                  key={one}
                  // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a day of the grid can have the focus
                  role="gridcell"
                  data-day={one}
                  data-outside={!one.startsWith(month) || undefined}
                  data-today={one === today || undefined}
                  data-over={over === one || undefined}
                  aria-selected={one === day}
                  aria-label={`${FULL.format(dateOfDay(one))}, ${own.length} ${own.length === 1 ? "item" : "items"}`}
                  tabIndex={one === day ? 0 : -1}
                  onClick={() => onDay(one)}
                  onDoubleClick={() => onAdd(one)}
                  onKeyDown={(event) => onKeyDown(event, one)}
                  onDragOver={(event) => {
                    if (!accepts(event)) return;
                    event.preventDefault();
                    setOver(one);
                  }}
                  onDragLeave={() => setOver("")}
                  onDrop={(event) => {
                    event.preventDefault();
                    setOver("");
                    const dropped = droppedItem(event, items);
                    if (dropped)
                      onMove(
                        dropped.item,
                        startAfterDrag(dropped.item, dropped.day, one),
                      );
                  }}
                >
                  <button
                    type="button"
                    className="copper-calendar-date"
                    tabIndex={-1}
                    aria-label={`Open the week of ${FULL.format(dateOfDay(one))}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpenDay(one);
                    }}
                  >
                    {Number(one.slice(8))}
                  </button>
                  {shown.map((item) => (
                    <CalendarItemButton
                      key={item.key}
                      item={item}
                      day={one}
                      onOpen={onOpen}
                      onMove={onMove}
                    />
                  ))}
                  {own.length > shown.length ? (
                    <button
                      type="button"
                      className="copper-calendar-more"
                      onClick={(event) => {
                        event.stopPropagation();
                        onOpenDay(one);
                      }}
                    >
                      {own.length - shown.length} more
                    </button>
                  ) : null}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
