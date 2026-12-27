import { CircleHelp, FileText, Repeat2 } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { runCommand } from "@/app/commands/registry";
import {
  CalendarItemButton,
  KIND_ICONS,
} from "@/features/calendar/calendar-item";
import {
  type CalendarItem,
  itemsByDay,
  KIND_LABELS,
} from "@/features/calendar/items";
import { HabitsSection } from "@/features/habits/habits-section";
import { dayLabel } from "@/features/note-todos/todo-groups";
import { useDueCount } from "@/features/review/queries";
import { isFinishedIssue } from "@/features/tasks/issue-facts";
import { ProjectIcon } from "@/features/tasks/project-icons";
import { projectsToReview } from "@/features/tasks/project-review";
import { useTaskIssues, useTaskProjects } from "@/features/tasks/queries";
import { dayOf, isWholeDay, moveDay } from "../../../shared/calendar";

const RECENT = 6;
const AHEAD = 7;

export interface RecentNote {
  path: string;
  title: string;
}

/** What the sections of Today can show and do. */
export interface TodayContext {
  vaultId: string;
  today: string;
  items: readonly CalendarItem[];
  recent: readonly RecentNote[];
  onOpen: (item: CalendarItem) => void;
  onMove: (item: CalendarItem, target: string) => void;
  onFinish: (item: CalendarItem) => void;
  onOpenNote: (path: string) => void;
  onReview?: () => void;
  onOpenIssue?: (id: string) => void;
  /** Sections that the user took off the page. */
  hidden?: readonly string[];
}

/**
 * The sections of Today in their first order. A new one needs a line here. Its
 * view draws a `Section`, or nothing while there is nothing to tell. The id is
 * saved in sessions, so it never changes.
 */
export const TODAY_SECTIONS: readonly {
  id: string;
  title: string;
  View: ComponentType<TodayContext>;
}[] = [
  { id: "waiting", title: "Waiting on you", View: Waiting },
  { id: "schedule", title: "Schedule", View: Schedule },
  { id: "planned", title: "Planned", View: Planned },
  { id: "due", title: "Due", View: Due },
  { id: "habits", title: "Habits", View: Habits },
  { id: "ahead", title: "Next 7 days", View: Ahead },
  { id: "review", title: "To review", View: Review },
  { id: "projects", title: "Projects to review", View: Projects },
  { id: "recent", title: "Recent notes", View: Recent },
];

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Schedule({ today, items, onOpen, onMove }: TodayContext) {
  const own = (itemsByDay(items, [today]).get(today) ?? []).filter(
    ({ kind }) => kind === "event" || kind === "block",
  );
  return (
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
  );
}

function Due({ today, items, onOpen, onFinish }: TodayContext) {
  const open = items.filter(
    ({ kind, done }) => (kind === "issue" || kind === "todo") && !done,
  );
  const overdue = open.filter((item) => dayOf(item.start) < today);
  const due = open.filter((item) => dayOf(item.start) === today);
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
  return (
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
  );
}

function Habits({ vaultId, today }: TodayContext) {
  return (
    <Section title="Habits">
      <HabitsSection vaultId={vaultId} today={today} />
    </Section>
  );
}

function Ahead({ today, items, onOpen, onMove }: TodayContext) {
  const days = Array.from({ length: AHEAD }, (_, at) => moveDay(today, at + 1));
  const perDay = itemsByDay(items, days);
  const ahead = days
    .map((day) => ({
      day,
      items: (perDay.get(day) ?? []).filter(
        (item) => item.kind !== "journal" && !item.done,
      ),
    }))
    .filter(({ items: own }) => own.length);
  return (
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
  );
}

/** Only there while a note is due. */
function Review({ vaultId, onReview }: TodayContext) {
  const due = useDueCount(vaultId);
  if (!due) return null;
  return (
    <Section title="To review">
      <Rows
        rows={[
          {
            id: "notes",
            icon: <Repeat2 size={13} aria-hidden />,
            title: `${due} ${due === 1 ? "note" : "notes"}`,
            open: onReview,
          },
        ]}
      />
    </Section>
  );
}

function Rows({
  rows,
}: {
  rows: readonly {
    id: string;
    icon: ReactNode;
    title: string;
    detail?: string;
    open?: () => void;
  }[];
}) {
  return (
    <ul className="copper-today-notes">
      {rows.map(({ id, icon, title, detail, open }) => (
        <li key={id}>
          <button type="button" onClick={open}>
            {icon}
            <span>{title}</span>
            {detail ? <small>{detail}</small> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Questions and results from other programs. */
function Waiting({ vaultId }: TodayContext) {
  const waiting = (useTaskIssues(vaultId).data ?? []).filter(
    (issue) => issue.waiting,
  );
  if (!waiting.length) return null;
  return (
    <Section title="Waiting on you">
      <Rows
        rows={waiting.map((issue) => ({
          id: issue.id,
          icon: <CircleHelp size={13} aria-hidden />,
          title: issue.title,
          detail: issue.id,
          open: () => runCommand("open-waiting"),
        }))}
      />
    </Section>
  );
}

/** Issues planned for today or before. Each issue shows once on Today. */
function Planned({
  vaultId,
  today,
  items,
  hidden = [],
  onOpenIssue,
}: TodayContext) {
  // The user can hide the other places, so look at what they really show.
  const due = new Set(
    hidden.includes("due")
      ? []
      : items.flatMap((item) =>
          item.kind === "issue" && dayOf(item.start) <= today
            ? [item.issue.id]
            : [],
        ),
  );
  const projects = useTaskProjects(vaultId).data ?? [];
  const planned = (useTaskIssues(vaultId).data ?? [])
    .filter(
      (issue) =>
        issue.planned &&
        issue.planned <= today &&
        !(issue.waiting && !hidden.includes("waiting")) &&
        !due.has(issue.id) &&
        !isFinishedIssue(issue, projects),
    )
    .sort((a, b) => (a.planned ?? "").localeCompare(b.planned ?? ""));
  if (!planned.length) return null;
  const Icon = KIND_ICONS.issue;
  return (
    <Section title="Planned">
      <Rows
        rows={planned.map(({ id, title, planned: day }) => ({
          id,
          icon: <Icon size={13} aria-hidden />,
          title,
          detail: day && day < today ? `${id} · ${dayLabel(day, today)}` : id,
          open: () => onOpenIssue?.(id),
        }))}
      />
    </Section>
  );
}

function Projects({ vaultId, today }: TodayContext) {
  const due = projectsToReview(useTaskProjects(vaultId).data ?? [], today);
  if (!due.length) return null;
  return (
    <Section title="Projects to review">
      <Rows
        rows={due.map(({ id, icon, title }) => ({
          id,
          icon: <ProjectIcon name={icon} size={13} />,
          title,
          open: () => runCommand("review-projects"),
        }))}
      />
    </Section>
  );
}

function Recent({ recent, onOpenNote }: TodayContext) {
  return (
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
  );
}
