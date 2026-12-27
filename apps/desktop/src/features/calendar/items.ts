import type { JournalEntry } from "@/lib/copper/journal";
import type { NoteTodoItem } from "@/lib/copper/note-todos";
import type { TaskIssue } from "@/lib/copper/tasks";
import {
  type CalendarEvent,
  dayOf,
  isWholeDay,
  minutesBetween,
  moveDay,
  moveTime,
} from "../../../shared/calendar";
import type { Entry } from "../../../shared/focus";
import { journalEntryTitle } from "../../../shared/journal";
import { localDay } from "../../../shared/local-day";

export const ITEM_KINDS = [
  "event",
  "issue",
  "todo",
  "block",
  "journal",
] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const KIND_LABELS: Record<ItemKind, string> = {
  event: "Events",
  issue: "Issues",
  todo: "To-dos",
  block: "Time blocks",
  journal: "Journal",
};

type Source =
  | { kind: "event"; event: CalendarEvent }
  | { kind: "issue"; issue: TaskIssue }
  | { kind: "todo"; todo: NoteTodoItem }
  | { kind: "block"; block: Entry }
  | { kind: "journal"; entry: JournalEntry };

export type CalendarItem = Source & {
  key: string;
  title: string;
  /** Local time, or only a day. */
  start: string;
  end: string;
  /** Work that is finished, which stays visible but faint. */
  done?: boolean;
};

const localTime = (at: number) => {
  const date = new Date(at);
  const two = (part: number) => String(part).padStart(2, "0");
  return `${localDay(date)}T${two(date.getHours())}:${two(date.getMinutes())}`;
};
const onDay = (day: string) => ({ start: day, end: day });

export function calendarItems({
  events = [],
  issues = [],
  todos = [],
  blocks = [],
  journal = [],
  isDone = ({ status }) => status === "done" || status === "canceled",
}: {
  events?: readonly CalendarEvent[];
  issues?: readonly TaskIssue[];
  todos?: readonly NoteTodoItem[];
  blocks?: readonly Entry[];
  journal?: readonly JournalEntry[];
  isDone?: (issue: TaskIssue) => boolean;
}): CalendarItem[] {
  return [
    ...events.map(
      (event): CalendarItem => ({
        kind: "event",
        event,
        key: `event:${event.file}:${event.uid}:${event.occurrence ?? ""}`,
        title: event.title,
        start: event.start,
        end: event.end,
      }),
    ),
    ...blocks.map(
      (block): CalendarItem => ({
        kind: "block",
        block,
        key: `block:${block.id}`,
        title: block.label,
        start: localTime(block.at),
        end: localTime(block.at + block.seconds * 1000),
      }),
    ),
    ...issues.flatMap((issue): CalendarItem[] =>
      issue.due
        ? [
            {
              kind: "issue",
              issue,
              key: `issue:${issue.id}`,
              title: issue.title,
              ...onDay(dayOf(issue.due)),
              done: isDone(issue),
            },
          ]
        : [],
    ),
    ...todos.flatMap((todo): CalendarItem[] =>
      todo.due
        ? [
            {
              kind: "todo",
              todo,
              key: `todo:${todo.path}:${todo.line}`,
              title: todo.text,
              ...onDay(todo.due),
              done: todo.done,
            },
          ]
        : [],
    ),
    ...journal.flatMap((entry): CalendarItem[] => {
      const at = Date.parse(entry.created);
      return Number.isNaN(at)
        ? []
        : [
            {
              kind: "journal",
              entry,
              key: `journal:${entry.path}`,
              title: journalEntryTitle(entry.body),
              ...onDay(localDay(new Date(at))),
            },
          ];
    }),
  ];
}

/** Whole days first, then by time, and then by kind. Journal entries are last. */
export const inOrder = (a: CalendarItem, b: CalendarItem) =>
  Number(a.kind === "journal") - Number(b.kind === "journal") ||
  Number(isWholeDay(b.start)) - Number(isWholeDay(a.start)) ||
  a.start.localeCompare(b.start) ||
  ITEM_KINDS.indexOf(a.kind) - ITEM_KINDS.indexOf(b.kind) ||
  a.title.localeCompare(b.title);

/** An event that ends at midnight does not belong to the next day. */
const lastDay = ({ start, end }: CalendarItem) =>
  end.endsWith("T00:00") && end > start ? moveDay(end, -1) : dayOf(end);

export function itemsByDay(
  items: readonly CalendarItem[],
  days: readonly string[],
): ReadonlyMap<string, CalendarItem[]> {
  const map = new Map(days.map((day) => [day, [] as CalendarItem[]]));
  for (const item of items) {
    const last = lastDay(item);
    for (let day = dayOf(item.start); day <= last; day = moveDay(day, 1))
      map.get(day)?.push(item);
  }
  for (const list of map.values()) list.sort(inOrder);
  return map;
}

/** Journal entries keep the day they were written on. */
export const canMove = (item: CalendarItem) => item.kind !== "journal";

/** The times of an item after it is dropped on a day, or on a time of a day. */
export function droppedAt(
  item: Pick<CalendarItem, "start" | "end">,
  to: string,
): { start: string; end: string } {
  const whole = isWholeDay(item.start);
  const start = isWholeDay(to) && !whole ? `${to}${item.start.slice(10)}` : to;
  // An event for whole days gets an hour when it is dropped on a time.
  const length =
    whole && !isWholeDay(to) ? 60 : minutesBetween(item.start, item.end);
  return { start, end: moveTime(start, length) };
}

/**
 * Where an item starts after one of its parts is dropped. A long item has a part
 * on each of its days, and goes as far as the part that was dragged.
 */
export function startAfterDrag(
  item: Pick<CalendarItem, "start">,
  /** The day of the part that was dragged. */
  part: string,
  to: string,
): string {
  if (isWholeDay(to))
    return moveDay(item.start, minutesBetween(part, to) / 1440);
  // A later part starts at midnight, and an item for whole days has no time.
  return isWholeDay(item.start) || part <= dayOf(item.start)
    ? to
    : moveTime(to, minutesBetween(part, item.start));
}

export interface Placed {
  item: CalendarItem;
  /** Minutes from midnight of this day. */
  from: number;
  to: number;
  column: number;
  columns: number;
}

const SHORTEST = 24;
/** Puts the timed items of one day beside each other where they overlap. */
export function placeTimes(
  items: readonly CalendarItem[],
  day: string,
): Placed[] {
  const placed = items
    .filter(({ start }) => !isWholeDay(start))
    .map((item) => {
      const from = Math.max(0, minutesBetween(day, item.start));
      const to = Math.min(1440, minutesBetween(day, item.end));
      return { item, from, to: Math.max(to, from + SHORTEST) };
    })
    .sort((a, b) => a.from - b.from || b.to - a.to);
  const result: Placed[] = [];
  let group: Placed[] = [];
  let groupEnd = -1;
  const close = () => {
    const columns = Math.max(0, ...group.map(({ column }) => column)) + 1;
    for (const one of group) one.columns = columns;
    result.push(...group);
    group = [];
  };
  for (const one of placed) {
    if (one.from >= groupEnd) close();
    const taken = new Set(
      group.filter(({ to }) => to > one.from).map(({ column }) => column),
    );
    let column = 0;
    while (taken.has(column)) column += 1;
    group.push({ ...one, column, columns: 1 });
    groupEnd = Math.max(groupEnd, one.to);
  }
  close();
  return result;
}

const parts = (day: string) => {
  const [year = 0, month = 1, date = 1] = dayOf(day).split("-").map(Number);
  return { year, month: month - 1, date };
};
export const dateOfDay = (day: string) => {
  const { year, month, date } = parts(day);
  return new Date(year, month, date);
};
export const weekOf = (day: string) => {
  const first = moveDay(day, -dateOfDay(day).getDay());
  return Array.from({ length: 7 }, (_, at) => moveDay(first, at));
};
export function monthOf(day: string): string[] {
  const { year, month } = parts(day);
  const first = weekOf(localDay(new Date(year, month, 1)))[0] ?? day;
  const last = localDay(new Date(year, month + 1, 0));
  const weeks = Math.ceil((minutesBetween(first, last) / 1440 + 1) / 7);
  return Array.from({ length: weeks * 7 }, (_, at) => moveDay(first, at));
}
/** The same date in another month, or its last day when it is shorter. */
export function moveMonth(day: string, by: number): string {
  const { year, month, date } = parts(day);
  const last = new Date(year, month + by + 1, 0).getDate();
  return localDay(new Date(year, month + by, Math.min(date, last)));
}

export const clockOf = (time: string) =>
  new Date(`${time.slice(0, 16)}:00`).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
