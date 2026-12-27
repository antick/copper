import {
  type CalendarEvent,
  dayOf,
  instantOfTime,
  isWholeDay,
} from "./calendar";

export interface Reminder {
  title: string;
  body: string;
}

/** A computer that slept shows what it missed, but not from long ago. */
const LATE_MS = 60 * 60_000;

const clock = (time: string) =>
  new Date(instantOfTime(time)).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });

/** When an event reminds, or null. A whole day reminds in the morning. */
export function reminderTime(
  event: Pick<CalendarEvent, "start" | "remind">,
  morning: string,
): number | null {
  if (event.remind === null) return null;
  const start = isWholeDay(event.start)
    ? `${event.start}T${morning}`
    : event.start;
  return instantOfTime(start) - event.remind * 60_000;
}

/** The reminders that came due after `since`, up to `now`. */
export function dueEvents(
  events: readonly CalendarEvent[],
  since: number,
  now: number,
  morning: string,
): Reminder[] {
  const from = Math.max(since, now - LATE_MS);
  return events.flatMap((event) => {
    const at = reminderTime(event, morning);
    if (at === null || at <= from || at > now) return [];
    const when = isWholeDay(event.start)
      ? "All day"
      : `${clock(event.start)} – ${clock(event.end)}`;
    return [
      {
        title: event.title,
        body: event.place ? `${when} · ${event.place}` : when,
      },
    ];
  });
}

export interface DueWork {
  title: string;
  due: string;
}

/** One message for all work that is due, or null when there is none. */
export function workReminder(
  work: readonly DueWork[],
  today: string,
): Reminder | null {
  const due = work.filter((item) => dayOf(item.due) === today);
  const late = work.filter((item) => dayOf(item.due) < today);
  if (!due.length && !late.length) return null;
  const parts = [
    ...(due.length ? [`${due.length} due today`] : []),
    ...(late.length ? [`${late.length} overdue`] : []),
  ];
  const names = [...due, ...late].slice(0, 3).map(({ title }) => title);
  const more = due.length + late.length - names.length;
  return {
    title: parts.join(", "),
    body: names.join(", ") + (more > 0 ? ` and ${more} more` : ""),
  };
}

/** Whether a time of day such as `09:00` passed between two instants. */
export function passed(clockTime: string, since: number, now: number) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clockTime);
  if (!match) return false;
  // After midnight, the last time was yesterday.
  return [0, 1].some((daysAgo) => {
    const at = new Date(now);
    at.setDate(at.getDate() - daysAgo);
    at.setHours(Number(match[1]), Number(match[2]), 0, 0);
    return (
      at.getTime() > Math.max(since, now - 6 * LATE_MS) && at.getTime() <= now
    );
  });
}
