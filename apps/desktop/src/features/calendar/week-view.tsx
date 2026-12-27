import { type DragEvent, useEffect, useRef, useState } from "react";
import {
  CalendarItemButton,
  droppedItem,
  ITEM_DRAG,
} from "@/features/calendar/calendar-item";
import {
  type CalendarItem,
  clockOf,
  dateOfDay,
  itemsByDay,
  placeTimes,
  startAfterDrag,
} from "@/features/calendar/items";
import { WEEKDAY } from "@/features/calendar/month-view";
import { isWholeDay, moveTime } from "../../../shared/calendar";

const HOUR = 44;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const STEP = 15;
/** The time under the pointer, in steps of a quarter of an hour. */
const minutesAt = (y: number) =>
  Math.max(
    0,
    Math.min(1440 - STEP, Math.round((y / HOUR) * (60 / STEP)) * STEP),
  );

export function WeekView({
  days,
  today,
  items,
  onOpen,
  onAdd,
  onMove,
}: {
  days: readonly string[];
  today: string;
  items: readonly CalendarItem[];
  onOpen: (item: CalendarItem) => void;
  /** A day, or a time of a day. */
  onAdd: (at: string) => void;
  onMove: (item: CalendarItem, target: string) => void;
}) {
  const perDay = itemsByDay(items, days);
  const scroll = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState("");
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Most of a day happens after seven.
    if (scroll.current) scroll.current.scrollTop = 7 * HOUR;
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const accepts = (event: DragEvent) =>
    event.dataTransfer.types.includes(ITEM_DRAG);
  const columns = { gridTemplateColumns: `64px repeat(${days.length}, 1fr)` };
  return (
    <div className="copper-calendar-week" ref={scroll}>
      <div className="copper-calendar-week-head" style={columns}>
        <span className="copper-calendar-all-day">All day</span>
        {days.map((day) => (
          <div
            key={day}
            data-today={day === today || undefined}
            data-over={over === day || undefined}
            onDoubleClick={() => onAdd(day)}
            onDragOver={(event) => {
              if (!accepts(event)) return;
              event.preventDefault();
              setOver(day);
            }}
            onDragLeave={() => setOver("")}
            onDrop={(event) => {
              event.preventDefault();
              setOver("");
              const dropped = droppedItem(event, items);
              if (dropped)
                onMove(
                  dropped.item,
                  startAfterDrag(dropped.item, dropped.day, day),
                );
            }}
          >
            <button
              type="button"
              className="copper-calendar-week-day"
              aria-label={`New event on ${dateOfDay(day).toLocaleDateString(undefined, { dateStyle: "full" })}`}
              onClick={() => onAdd(day)}
            >
              {WEEKDAY.format(dateOfDay(day))}
              <strong>{Number(day.slice(8))}</strong>
            </button>
            {(perDay.get(day) ?? [])
              .filter(({ start }) => isWholeDay(start))
              .map((item) => (
                <CalendarItemButton
                  key={item.key}
                  item={item}
                  day={day}
                  onOpen={onOpen}
                  onMove={onMove}
                />
              ))}
          </div>
        ))}
      </div>
      <div className="copper-calendar-hours" style={columns}>
        <div className="copper-calendar-times" aria-hidden="true">
          {HOURS.map((hour) => (
            <span key={hour} style={{ height: HOUR }}>
              {hour ? clockOf(moveTime("2000-01-01T00:00", hour * 60)) : ""}
            </span>
          ))}
        </div>
        {days.map((day) => (
          <div
            key={day}
            className="copper-calendar-column"
            data-today={day === today || undefined}
            style={{ height: HOUR * 24, backgroundSize: `100% ${HOUR}px` }}
            onDoubleClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              onAdd(
                moveTime(
                  `${day}T00:00`,
                  Math.floor(minutesAt(event.clientY - box.top) / 30) * 30,
                ),
              );
            }}
            onDragOver={(event) => {
              if (accepts(event)) event.preventDefault();
            }}
            onDrop={(event) => {
              event.preventDefault();
              const dropped = droppedItem(event, items);
              if (!dropped) return;
              const box = event.currentTarget.getBoundingClientRect();
              // Issues and to-dos have a day, but no time.
              const timed =
                dropped.item.kind === "event" || dropped.item.kind === "block";
              onMove(
                dropped.item,
                startAfterDrag(
                  dropped.item,
                  dropped.day,
                  timed
                    ? moveTime(
                        `${day}T00:00`,
                        minutesAt(event.clientY - box.top - dropped.held),
                      )
                    : day,
                ),
              );
            }}
          >
            {placeTimes(perDay.get(day) ?? [], day).map(
              ({ item, from, to, column, columns: across }) => (
                <div
                  key={item.key}
                  className="copper-calendar-timed"
                  style={{
                    top: (from / 60) * HOUR,
                    height: ((to - from) / 60) * HOUR,
                    left: `${(column / across) * 100}%`,
                    width: `${100 / across}%`,
                  }}
                >
                  <CalendarItemButton
                    item={item}
                    day={day}
                    onOpen={onOpen}
                    onMove={onMove}
                    showEnd
                  />
                </div>
              ),
            )}
            {day === today ? (
              <span
                className="copper-calendar-now"
                style={{
                  top: ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR,
                }}
              />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
