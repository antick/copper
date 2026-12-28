/**
 * Reads values typed at the end of a title: dates, priority, labels, a project,
 * an estimate and a repeat.
 */

import { localDay } from "./local-day";
import { isDay, type TodoPriority } from "./note-todos";
import { firstRepeat, parseRepeat, repeatText } from "./repeat";

export type QuickKind =
  | "due"
  | "planned"
  | "priority"
  | "label"
  | "project"
  | "estimate"
  | "repeat";
export interface QuickValue {
  kind: QuickKind;
  /** The words as typed. */
  text: string;
  value: string;
  /** What to show when the value is an id. */
  label?: string;
}
export interface QuickProject {
  id: string;
  title: string;
}
export interface QuickIssue {
  title: string;
  due: string | null;
  priority: TodoPriority | null;
  labels: string[];
  planned?: string;
  project?: string;
  /** Minutes. */
  estimate?: number;
  repeat?: string;
  /** What was read, in the order it was typed. */
  found: QuickValue[];
}

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const FULL_MONTHS =
  /^(january|february|march|april|may|june|july|august|september|october|november|december)$/;
const PRIORITIES: readonly TodoPriority[] = ["low", "medium", "high", "urgent"];

/** Minutes of work, up to one day. */
export const isEstimate = (minutes: unknown) =>
  Number.isInteger(minutes) && Number(minutes) > 0 && Number(minutes) <= 1440;

/** Minutes in `~45m`, `~2h` or `~1h30m`, up to one day. */
function minutesOf(word: string): number | null {
  const [, hours, minutes] = /^~(?:(\d+)h)?(?:(\d+)m?)?$/i.exec(word) ?? [];
  const total = Number(hours ?? 0) * 60 + Number(minutes ?? 0);
  return isEstimate(total) ? total : null;
}

/** The longest end of the title that is a repeat, as a number of words. */
function repeatWords(words: readonly string[]): number {
  for (let at = 1; at < words.length; at += 1)
    if (
      words[at].toLowerCase() === "every" &&
      parseRepeat(words.slice(at).join(" "))
    )
      return words.length - at;
  return 0;
}

const weekday = (word: string, short: boolean) =>
  WEEKDAYS.findIndex(
    (name) =>
      name === word ||
      (short && word.length >= 3 && word.length <= 5 && name.startsWith(word)),
  );

/** The day two words or one name, or null. Short weekdays need "next". */
function dayOf(words: readonly string[], now: Date): string | null {
  const from = (days: number) =>
    localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  const until = (day: number) => (day - now.getDay() + 7) % 7 || 7;
  const [first = "", second] = words.map((word) => word.toLowerCase());
  if (second === undefined) {
    if (first === "today") return from(0);
    if (first === "tomorrow") return from(1);
    if (isDay(first)) return first;
    const day = weekday(first, false);
    return day < 0 ? null : from(until(day));
  }
  if (first === "next") {
    if (second === "week") return from(until(1));
    if (second === "month")
      return localDay(new Date(now.getFullYear(), now.getMonth() + 1, 1));
    const day = weekday(second, true);
    if (day < 0) return null;
    // "Next Friday" is the one after the week that ends on Sunday.
    const toSunday = (7 - now.getDay()) % 7;
    return from(until(day) + (until(day) <= toSunday ? 7 : 0));
  }
  const [name, number] = /^\d/.test(first) ? [second, first] : [first, second];
  const month = MONTHS.findIndex(
    (item) =>
      name === item || (FULL_MONTHS.test(name) && name.startsWith(item)),
  );
  const date = /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(number)?.[1];
  if (month < 0 || !date) return null;
  for (const year of [now.getFullYear(), now.getFullYear() + 1]) {
    const day = `${year}-${String(month + 1).padStart(2, "0")}-${date.padStart(2, "0")}`;
    if (isDay(day) && day >= from(0)) return day;
  }
  return null;
}

/**
 * Only the end of the title counts, so "Fix the today view" stays as it is.
 * `kept` are words that the user wants in the title.
 */
export function parseQuickIssue(
  input: string,
  now: Date = new Date(),
  kept: readonly string[] = [],
  projects: readonly QuickProject[] = [],
): QuickIssue {
  const words = input.trim().split(/\s+/).filter(Boolean);
  const found: QuickValue[] = [];
  const has = (kind: QuickKind) => found.some((item) => item.kind === kind);
  const take = (
    count: number,
    kind: QuickKind,
    value: string,
    label?: string,
  ) => {
    // A title needs at least one word of its own.
    if (words.length <= count) return false;
    const text = words.slice(-count).join(" ");
    if (kept.includes(text)) return false;
    words.splice(-count);
    found.unshift({ kind, text, value, ...(label ? { label } : {}) });
    return true;
  };
  /** Where the words begin that name a project, as in `::Garden plan`. */
  const projectIn = (all: readonly string[]) => {
    const back = [...all].reverse().findIndex((word) => word.startsWith("::"));
    const at = all.length - 1 - back;
    const name = all.slice(at).join(" ").slice(2).toLowerCase();
    const project =
      back >= 0 && at > 0
        ? projects.find(
            ({ id, title }) => title.toLowerCase() === name || id === name,
          )
        : undefined;
    return project && { at, project };
  };
  for (;;) {
    const last = words.at(-1) ?? "";
    const label = /^#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)$/u.exec(last)?.[1];
    if (label && !/^\d+$/.test(label)) {
      if (take(1, "label", label)) continue;
      break;
    }
    if (/^!{1,4}$/.test(last) && !has("priority")) {
      if (take(1, "priority", PRIORITIES[last.length - 1])) continue;
      break;
    }
    const minutes = has("estimate") ? null : minutesOf(last);
    if (minutes) {
      if (take(1, "estimate", String(minutes))) continue;
      break;
    }
    // Before a date, because "every friday" ends with one.
    const repeats = has("repeat") ? 0 : repeatWords(words);
    if (repeats) {
      const rule = parseRepeat(words.slice(-repeats).join(" "));
      if (rule && take(repeats, "repeat", repeatText(rule))) continue;
      break;
    }
    if (!has("project")) {
      const named = projectIn(words);
      if (named) {
        const { at, project } = named;
        const count = words.length - at;
        if (take(count, "project", project.id, project.title)) continue;
        break;
      }
    }
    const pair = words.length > 1 ? dayOf(words.slice(-2), now) : null;
    const day = pair ?? dayOf(words.slice(-1), now);
    if (!day) break;
    const size = pair ? 2 : 1;
    if (
      /^plan(?:ned)?$/i.test(words.at(-size - 1) ?? "") &&
      // The word can also end the name of a project.
      (has("project") || !projectIn(words.slice(0, -size)))
    ) {
      if (!has("planned") && take(size + 1, "planned", day)) continue;
      break;
    }
    if (has("due") || !take(size, "due", day)) break;
    // "Call Sam by Friday" becomes "Call Sam".
    if (words.length > 1 && /^(by|due|on)$/i.test(words.at(-1) ?? ""))
      words.pop();
  }
  const readValue = (kind: QuickKind) =>
    found.find((item) => item.kind === kind)?.value ?? null;
  const repeat = readValue("repeat") ?? undefined;
  const rule = parseRepeat(repeat);
  return {
    title: found.length ? words.join(" ") : input.trim(),
    // "Every Friday" has its first day next Friday.
    due:
      readValue("due") ??
      (rule && !has("planned") ? firstRepeat(rule, localDay(now)) : null),
    planned: readValue("planned") ?? undefined,
    project: readValue("project") ?? undefined,
    estimate: Number(readValue("estimate")) || undefined,
    repeat,
    priority: readValue("priority") as TodoPriority | null,
    labels: [
      ...new Set(
        found.flatMap((item) => (item.kind === "label" ? [item.value] : [])),
      ),
    ],
    found,
  };
}
