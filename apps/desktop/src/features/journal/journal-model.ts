import type { JournalEntry } from "@/lib/copper/journal";
import type { JournalTarget, JournalView } from "@/lib/copper/settings";
import { expandJournalTag, journalTagMatches } from "../../../shared/journal";

export const JOURNAL_VIEW_LABELS: Record<JournalView, string> = {
  all: "All entries",
  today: "Today",
  pinned: "Pinned",
  open: "Open checklists",
  archived: "Archived",
};

export const HEATMAP_WEEKS = 17;

export function journalTargetLabel(target: JournalTarget) {
  if (target.kind === "day") return journalDayLabel(target.day);
  return target.kind === "tag"
    ? `#${target.tag}`
    : JOURNAL_VIEW_LABELS[target.view];
}

/** Local calendar day, `YYYY-MM-DD`. */
export function localDayKey(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function filterJournalEntries(
  entries: readonly JournalEntry[],
  target: JournalTarget,
  query: string,
  now = new Date(),
): JournalEntry[] {
  const today = localDayKey(now);
  const needle = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (target.kind === "view") {
      if (target.view === "archived") {
        if (!entry.archived) return false;
      } else if (entry.archived) {
        return false;
      }
      if (target.view === "today" && localDayKey(entry.created) !== today)
        return false;
      if (target.view === "pinned" && !entry.pinned) return false;
      if (target.view === "open" && entry.openTasks === 0) return false;
    } else if (target.kind === "day") {
      if (entry.archived || localDayKey(entry.created) !== target.day)
        return false;
    } else if (entry.archived || !journalTagMatches(entry.tags, target.tag)) {
      return false;
    }
    return !needle || entry.body.toLowerCase().includes(needle);
  });
}

export interface JournalGroup {
  key: string;
  label: string;
  entries: JournalEntry[];
}

const DAY_FORMATTER = new Intl.DateTimeFormat("en", {
  weekday: "short",
  month: "short",
  day: "numeric",
});
const DAY_WITH_YEAR_FORMATTER = new Intl.DateTimeFormat("en", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const TIME_FORMATTER = new Intl.DateTimeFormat("en", {
  hour: "numeric",
  minute: "2-digit",
});
const FULL_FORMATTER = new Intl.DateTimeFormat("en", {
  dateStyle: "full",
  timeStyle: "short",
});

export function formatJournalTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : TIME_FORMATTER.format(date);
}

export function formatJournalTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : FULL_FORMATTER.format(date);
}

export function journalDayLabel(dayKey: string, now = new Date()) {
  const today = localDayKey(now);
  if (dayKey === today) return "Today";
  if (dayKey === localDayKey(addDays(startOfDay(now), -1))) return "Yesterday";
  const [year, month, day] = dayKey.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return year === now.getFullYear()
    ? DAY_FORMATTER.format(date)
    : DAY_WITH_YEAR_FORMATTER.format(date);
}

/**
 * Pinned entries form their own group first (unless the view is already the
 * Pinned view); the rest are grouped by local day, newest first. Only the day
 * groups are paged by `limit`, so an older pinned entry is never hidden.
 */
export function groupJournalEntries(
  entries: readonly JournalEntry[],
  target: JournalTarget,
  now = new Date(),
  limit = Number.POSITIVE_INFINITY,
): { groups: JournalGroup[]; hidden: number } {
  const separatePinned = !(target.kind === "view" && target.view === "pinned");
  const isPinned = (entry: JournalEntry) =>
    separatePinned && entry.pinned && !entry.archived;
  const groups: JournalGroup[] = [];
  const pinned = entries.filter(isPinned);
  if (pinned.length)
    groups.push({ key: "pinned", label: "Pinned", entries: pinned });
  const rest = entries.filter((entry) => !isPinned(entry));
  const byDay = new Map<string, JournalEntry[]>();
  for (const entry of rest.slice(0, limit)) {
    const key = localDayKey(entry.created) || "undated";
    const list = byDay.get(key) ?? [];
    list.push(entry);
    byDay.set(key, list);
  }
  for (const [key, list] of byDay) {
    groups.push({
      key,
      label: key === "undated" ? "Undated" : journalDayLabel(key, now),
      entries: list,
    });
  }
  return { groups, hidden: Math.max(0, rest.length - limit) };
}

export interface JournalTagNode {
  tag: string;
  name: string;
  depth: number;
  count: number;
}

/**
 * Orders tags segment by segment so children follow their own parent:
 * `work`, `work/meeting`, then `work-log` (a plain string sort would put
 * `work-log` between `work` and `work/meeting`).
 */
function compareTagPaths(a: string, b: string) {
  const left = a.split("/");
  const right = b.split("/");
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
    const order = left[index].localeCompare(right[index]);
    if (order !== 0) return order;
  }
  return left.length - right.length;
}

/** Flattened, alphabetical tag tree with entry counts including nested tags. */
export function journalTagTree(
  entries: readonly JournalEntry[],
): JournalTagNode[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    if (entry.archived) continue;
    const seen = new Set(entry.tags.flatMap(expandJournalTag));
    for (const tag of seen) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.keys()].sort(compareTagPaths).map((tag) => {
    const parts = tag.split("/");
    return {
      tag,
      name: parts.at(-1) ?? tag,
      depth: parts.length - 1,
      count: counts.get(tag) ?? 0,
    };
  });
}

export interface JournalActivity {
  total: number;
  tagCount: number;
  streak: number;
  /** Days with entries in the heatmap window. */
  activeDays: number;
  /** Entries for each local day that has any. */
  perDay: ReadonlyMap<string, number>;
  weeks: Array<Array<{ day: string; count: number; level: number } | null>>;
  months: Array<{ label: string; week: number }>;
}

const MONTH_FORMATTER = new Intl.DateTimeFormat("en", { month: "short" });

function heatLevel(count: number) {
  if (count === 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count <= 4) return 3;
  return 4;
}

export function journalActivity(
  entries: readonly JournalEntry[],
  now = new Date(),
): JournalActivity {
  // Archived entries are out of the way everywhere, including the heatmap
  // and streak, so they match the entry and tag counts.
  const perDay = new Map<string, number>();
  for (const entry of entries) {
    if (entry.archived) continue;
    const key = localDayKey(entry.created);
    if (key) perDay.set(key, (perDay.get(key) ?? 0) + 1);
  }
  const today = startOfDay(now);
  let streak = 0;
  let cursor = perDay.has(localDayKey(today)) ? today : addDays(today, -1);
  while (perDay.has(localDayKey(cursor))) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  const firstWeekStart = addDays(
    today,
    -today.getDay() - (HEATMAP_WEEKS - 1) * 7,
  );
  const weeks: JournalActivity["weeks"] = [];
  const months: JournalActivity["months"] = [];
  let activeDays = 0;
  for (let week = 0; week < HEATMAP_WEEKS; week += 1) {
    const column: JournalActivity["weeks"][number] = [];
    for (let weekday = 0; weekday < 7; weekday += 1) {
      const date = addDays(firstWeekStart, week * 7 + weekday);
      if (date > today) {
        column.push(null);
        continue;
      }
      const day = localDayKey(date);
      const count = perDay.get(day) ?? 0;
      if (count) activeDays += 1;
      if (date.getDate() === 1 || (week === 0 && weekday === 0))
        months.push({ label: MONTH_FORMATTER.format(date), week });
      column.push({ day, count, level: heatLevel(count) });
    }
    weeks.push(column);
  }
  const tags = new Set(
    entries.filter((entry) => !entry.archived).flatMap((entry) => entry.tags),
  );
  return {
    total: entries.filter((entry) => !entry.archived).length,
    tagCount: tags.size,
    streak,
    activeDays,
    perDay,
    weeks,
    // The first column is labelled with its month only when the next month
    // label is far enough away not to collide with it.
    months:
      months.length > 1 && months[0].week === 0 && months[1].week < 3
        ? months.slice(1)
        : months,
  };
}

/** Weeks of a month from Sunday, with the days around it that fill them. */
export function monthDays(year: number, month: number) {
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0).getDate();
  const count = Math.ceil((first.getDay() + last) / 7) * 7;
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(year, month, 1 - first.getDay() + index);
    return {
      day: localDayKey(date),
      number: date.getDate(),
      inMonth: date.getMonth() === first.getMonth(),
    };
  });
}
