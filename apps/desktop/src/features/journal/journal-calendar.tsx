import { ChevronLeft, ChevronRight } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { localDayKey, monthDays } from "@/features/journal/journal-model";

const MONTH = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" });
const DAY = new Intl.DateTimeFormat("en", { dateStyle: "full" });
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const dateOf = (day: string) => {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
};

/** A month of Journal days. Choosing one shows its entries. */
export function JournalCalendar({
  perDay,
  today,
  selected,
  onOpenDay,
}: {
  perDay: ReadonlyMap<string, number>;
  today: string;
  selected?: string;
  onOpenDay: (day: string) => void;
}) {
  // One day can be reached with Tab, and arrow keys move it.
  const [cursor, setCursor] = useState(selected ?? today);
  const moveFocus = useRef(false);
  const grid = useRef<HTMLTableElement>(null);
  const month = dateOf(cursor);
  const days = monthDays(month.getFullYear(), month.getMonth());
  useEffect(() => {
    if (selected) setCursor(selected);
  }, [selected]);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor]);

  function turnMonth(by: number) {
    const last = new Date(
      month.getFullYear(),
      month.getMonth() + by + 1,
      0,
    ).getDate();
    setCursor(
      localDayKey(
        new Date(
          month.getFullYear(),
          month.getMonth() + by,
          Math.min(month.getDate(), last),
        ),
      ),
    );
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    }[event.key];
    if (step === undefined && !/^Page(Up|Down)$/.test(event.key)) return;
    event.preventDefault();
    moveFocus.current = true;
    if (step === undefined) turnMonth(event.key === "PageUp" ? -1 : 1);
    else
      setCursor(
        localDayKey(
          new Date(
            month.getFullYear(),
            month.getMonth(),
            month.getDate() + step,
          ),
        ),
      );
  }

  return (
    <div className="copper-journal-calendar">
      <div className="copper-journal-calendar-head">
        <strong aria-live="polite">{MONTH.format(month)}</strong>
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => turnMonth(-1)}
        >
          <ChevronLeft size={14} aria-hidden />
        </button>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => turnMonth(1)}
        >
          <ChevronRight size={14} aria-hidden />
        </button>
      </div>
      <table ref={grid} aria-label={MONTH.format(month)}>
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th key={name} scope="col" abbr={name}>
                {name[0]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: days.length / 7 }, (_, week) => (
            <tr key={days[week * 7].day}>
              {days
                .slice(week * 7, week * 7 + 7)
                .map(({ day, number, inMonth }) => {
                  const count = perDay.get(day) ?? 0;
                  const entries =
                    count === 1 ? "1 entry" : `${count || "no"} entries`;
                  return (
                    <td key={day}>
                      <button
                        type="button"
                        data-day={day}
                        data-outside={!inMonth || undefined}
                        data-entries={count > 0 || undefined}
                        aria-current={day === today ? "date" : undefined}
                        aria-pressed={day === selected}
                        aria-label={`${DAY.format(dateOf(day))}, ${entries}`}
                        tabIndex={day === cursor ? 0 : -1}
                        onKeyDown={onKeyDown}
                        onClick={() => {
                          setCursor(day);
                          onOpenDay(day);
                        }}
                      >
                        {number}
                      </button>
                    </td>
                  );
                })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
