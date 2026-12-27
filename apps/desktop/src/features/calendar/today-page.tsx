import { CalendarPlus, FileText, NotebookPen } from "lucide-react";
import type { ReactNode } from "react";
import {
  CalendarItemButton,
  KIND_ICONS,
} from "@/features/calendar/calendar-item";
import {
  type CalendarItem,
  dateOfDay,
  itemsByDay,
  KIND_LABELS,
} from "@/features/calendar/items";
import { dayLabel } from "@/features/note-todos/todo-groups";
import { dayOf, isWholeDay, moveDay } from "../../../shared/calendar";

const RECENT = 6;
const AHEAD = 7;

export interface RecentNote {
  path: string;
  title: string;
}

/** The day at a glance: what happens, what is due and what was open last. */
export function TodayPage({
  today,
  items,
  recent,
  onOpen,
  onMove,
  onFinish,
  onAdd,
  onDailyNote,
  onOpenNote,
}: {
  today: string;
  items: readonly CalendarItem[];
  recent: readonly RecentNote[];
  onOpen: (item: CalendarItem) => void;
  onMove: (item: CalendarItem, target: string) => void;
  onFinish: (item: CalendarItem) => void;
  onAdd: () => void;
  onDailyNote: () => void;
  onOpenNote: (path: string) => void;
}) {
  const days = Array.from({ length: AHEAD + 1 }, (_, at) => moveDay(today, at));
  const perDay = itemsByDay(items, days);
  const planned = (day: string) =>
    (perDay.get(day) ?? []).filter(
      ({ kind }) => kind === "event" || kind === "block",
    );
  const isWork = ({ kind }: CalendarItem) =>
    kind === "issue" || kind === "todo";
  const open = items.filter((item) => isWork(item) && !item.done);
  const overdue = open.filter((item) => dayOf(item.start) < today);
  const due = open.filter((item) => dayOf(item.start) === today);
  const ahead = days
    .slice(1)
    .map((day) => ({
      day,
      items: (perDay.get(day) ?? []).filter(
        (item) => item.kind !== "journal" && !item.done,
      ),
    }))
    .filter(({ items: own }) => own.length);
  const work = (list: CalendarItem[]) => (
    <ul className="copper-today-work">
      {list.map((item) => {
        const Icon = KIND_ICONS[item.kind];
        return (
          <li key={item.key}>
            <input
              type="checkbox"
              aria-label={`Finish ${item.title}`}
              checked={false}
              onChange={() => onFinish(item)}
            />
            <button type="button" onClick={() => onOpen(item)}>
              <span>{item.title}</span>
              <small>
                <Icon size={11} aria-hidden />
                {item.kind === "issue"
                  ? item.issue.id
                  : item.kind === "todo"
                    ? item.todo.title
                    : KIND_LABELS[item.kind]}
                {dayOf(item.start) < today
                  ? ` · ${dayLabel(dayOf(item.start), today)}`
                  : ""}
              </small>
            </button>
          </li>
        );
      })}
    </ul>
  );
  const own = planned(today);
  return (
    <article className="copper-today">
      <header>
        <h1>
          {dateOfDay(today).toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </h1>
        <button type="button" onClick={onDailyNote}>
          <NotebookPen size={14} aria-hidden /> Today’s note
        </button>
        <button type="button" onClick={onAdd}>
          <CalendarPlus size={14} aria-hidden /> New event
        </button>
      </header>
      <div className="copper-today-columns">
        <Section title="Schedule">
          {own.length ? (
            <div className="copper-today-schedule">
              {own.map((item) => (
                <CalendarItemButton
                  key={item.key}
                  item={item}
                  day={today}
                  onOpen={onOpen}
                  onMove={onMove}
                  showEnd={!isWholeDay(item.start)}
                />
              ))}
            </div>
          ) : (
            <p>No events or time blocks today.</p>
          )}
        </Section>
        <Section title="Due">
          {overdue.length ? (
            <>
              <h3 data-overdue="true">Overdue</h3>
              {work(overdue)}
              {due.length ? <h3>Today</h3> : null}
            </>
          ) : null}
          {due.length ? work(due) : null}
          {overdue.length || due.length ? null : (
            <p>Nothing is due. Issues and to-dos with a date show up here.</p>
          )}
        </Section>
        <Section title="Next 7 days">
          {ahead.length ? (
            ahead.map(({ day, items: list }) => (
              <div key={day} className="copper-today-schedule">
                <h3>{dayLabel(day, today)}</h3>
                {list.map((item) => (
                  <CalendarItemButton
                    key={item.key}
                    item={item}
                    day={day}
                    onOpen={onOpen}
                    onMove={onMove}
                  />
                ))}
              </div>
            ))
          ) : (
            <p>Nothing planned.</p>
          )}
        </Section>
        <Section title="Recent notes">
          <ul className="copper-today-notes">
            {recent.slice(0, RECENT).map(({ path, title }) => (
              <li key={path}>
                <button type="button" onClick={() => onOpenNote(path)}>
                  <FileText size={13} aria-hidden />
                  <span>{title}</span>
                  <small>{path.split("/").slice(0, -1).join("/")}</small>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
