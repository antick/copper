/**
 * Repeats written as words, such as `every 2 weeks on monday, thursday` or
 * `every month on the last day when done`. Issues, to-dos and project reviews
 * share them, and any editor can read them.
 */

import { localDay } from "./local-day";

export type RepeatUnit = "day" | "week" | "month" | "year";

export interface Repeat {
  every: number;
  unit: RepeatUnit;
  /** Weekdays of a weekly repeat. Sunday is 0. */
  weekdays?: number[];
  /** Day of a monthly repeat. A short month uses its last day. */
  monthDay?: number | "last";
  /** Counts from the day the work is done, not from its date. */
  whenDone?: boolean;
}

export const WEEKDAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;
const WORK_DAYS = [1, 2, 3, 4, 5];
const MOST = 999;

const weekdayOf = (word: string) =>
  WEEKDAY_NAMES.findIndex(
    (name) =>
      name === word ||
      name === word.replace(/s$/, "") ||
      (word.length >= 3 && word.length <= 5 && name.startsWith(word)),
  );

function weekdaysOf(text: string): number[] | null {
  const words = text.split(/\s*,\s*|\s+and\s+|\s+/).filter(Boolean);
  const days = words.map(weekdayOf);
  if (!days.length || days.includes(-1)) return null;
  return [...new Set(days)].sort((a, b) => a - b);
}

/** The rule in words, or null when Copper does not know it. */
export function parseRepeat(value: unknown): Repeat | null {
  if (typeof value !== "string") return null;
  let text = value.trim().toLowerCase().replace(/\s+/g, " ");
  const whenDone = / when done$/.test(text);
  if (whenDone) text = text.slice(0, -" when done".length);
  const done = whenDone ? { whenDone } : {};
  if (text === "every weekday")
    return { every: 1, unit: "week", weekdays: WORK_DAYS, ...done };
  const match = /^every (?:(\d+|other) )?(day|week|month|year)s?(?: on (.+))?$/;
  const [, count, unit, on] = match.exec(text) ?? [];
  if (!unit) {
    const weekdays = /^every (.+)$/.exec(text)?.[1];
    const days = weekdays ? weekdaysOf(weekdays) : null;
    return days && { every: 1, unit: "week", weekdays: days, ...done };
  }
  const every = count === "other" ? 2 : Number(count ?? 1);
  if (every < 1 || every > MOST) return null;
  const rule = { every, unit: unit as RepeatUnit, ...done };
  if (on === undefined) return rule;
  if (unit === "week") {
    const weekdays = weekdaysOf(on);
    return weekdays && { ...rule, weekdays };
  }
  if (unit !== "month") return null;
  if (/^(?:the )?last(?: day)?$/.test(on)) return { ...rule, monthDay: "last" };
  const day = Number(/^(?:the )?(\d{1,2})(?:st|nd|rd|th)?$/.exec(on)?.[1]);
  return day >= 1 && day <= 31 ? { ...rule, monthDay: day } : null;
}

export function ordinal(day: number): string {
  const teen = day % 100 >= 11 && day % 100 <= 13;
  const end = teen ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return `${day}${end}`;
}

/** The words that Copper writes for a rule. */
export function repeatText(rule: Repeat): string {
  const end = rule.whenDone ? " when done" : "";
  const { every, unit, weekdays, monthDay } = rule;
  if (every === 1 && weekdays?.join() === WORK_DAYS.join())
    return `every weekday${end}`;
  const start = every === 1 ? `every ${unit}` : `every ${every} ${unit}s`;
  const on =
    unit === "week" && weekdays?.length
      ? ` on ${weekdays.map((day) => WEEKDAY_NAMES[day]).join(", ")}`
      : unit === "month" && monthDay
        ? ` on the ${monthDay === "last" ? "last day" : ordinal(monthDay)}`
        : "";
  return `${start}${on}${end}`;
}

/** Days as numbers, so that a clock change never moves a date. */
const DAY_MS = 86_400_000;
const numberOf = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
const dayOf = (number: number) =>
  new Date(number * DAY_MS).toISOString().slice(0, 10);

export const addDays = (day: string, days: number) =>
  dayOf(numberOf(day) + days);
export const daysBetween = (from: string, to: string) =>
  numberOf(to) - numberOf(from);
export const weekdayOfDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).getUTCDay();

function monthLater(day: string, months: number, wanted: number | "last") {
  const [year, month] = day.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(wanted === "last" ? last : Math.min(wanted, last));
  return first.toISOString().slice(0, 10);
}

/** The first day of the rule after `day`. */
function step(rule: Repeat, day: string): string {
  const { every, unit, weekdays } = rule;
  if (unit === "day") return addDays(day, every);
  if (unit === "week") {
    if (!weekdays?.length) return addDays(day, every * 7);
    // Weeks start on Monday, so Sunday is the last day of its week.
    const place = (weekday: number) => (weekday + 6) % 7;
    const now = place(weekdayOfDay(day));
    const places = weekdays.map(place).sort((a, b) => a - b);
    const later = places.find((item) => item > now);
    return later === undefined
      ? addDays(day, every * 7 - now + places[0])
      : addDays(day, later - now);
  }
  const date = Number(day.slice(8));
  if (unit === "year") return monthLater(day, every * 12, date);
  const wanted = rule.monthDay ?? date;
  const same = monthLater(day, 0, wanted);
  return rule.monthDay && same > day ? same : monthLater(day, every, wanted);
}

/**
 * The next day after work with this date is done on `today`. Days that have
 * passed are left out, so late work does not come back late.
 */
export function nextRepeat(
  rule: Repeat,
  date: string | null,
  today: string = localDay(),
): { day: string; rule: Repeat } {
  const from = rule.whenDone || !date ? today : date;
  let kept = rule;
  // "Every month" from the 31st must not become the 28th after February.
  // Work "when done" has no such day: it counts from the last time.
  if (
    rule.unit === "month" &&
    !rule.whenDone &&
    !rule.monthDay &&
    Number(from.slice(8)) > 28
  )
    kept = { ...rule, monthDay: Number(from.slice(8)) };
  let day = step(kept, from);
  while (day < today) day = step(kept, day);
  return { day, rule: kept };
}

/** The first day a rule names from today on, or null when it names none. */
export function firstRepeat(rule: Repeat, today: string = localDay()) {
  if (rule.whenDone || (!rule.weekdays?.length && !rule.monthDay)) return null;
  return step({ ...rule, every: 1 }, addDays(today, -1));
}
