import { moveDay } from "./calendar";
import { isDay } from "./note-todos";
import { isArchivedPath } from "./task-paths";

/** Notes that come back at growing intervals. One answer sets the next day. */
export interface ReviewedNote {
  path: string;
  /** The next day, `YYYY-MM-DD`. */
  due: string;
  /** Days from the last answer to the next. 0 before the first answer. */
  days: number;
  /** The day of the last answer. */
  last?: string;
}

export interface ReviewData {
  version: 1;
  notes: ReviewedNote[];
}

export const NO_REVIEW: ReviewData = { version: 1, notes: [] };

export const ANSWERS = ["forgot", "hard", "good", "easy"] as const;
export type Answer = (typeof ANSWERS)[number];

/** How much longer the next interval is. After “Forgot” it starts again. */
const GROWTH = { hard: 1.3, good: 2.5, easy: 4 } as const;
/** A note comes back at least once a year. */
export const LONGEST = 365;

/** Days until the note comes back after an answer. */
export function nextDays(days: number, answer: Answer): number {
  if (answer === "forgot") return 1;
  const from = Math.max(1, days);
  // Each answer adds at least one day, so that a better one never comes sooner.
  const least = from + { hard: 1, good: 2, easy: 3 }[answer];
  return Math.min(LONGEST, Math.max(least, Math.round(from * GROWTH[answer])));
}

/** An interval in words, such as “4 days” or “2 months”. */
export function intervalLabel(days: number): string {
  const say = (count: number, unit: string) =>
    `${count} ${unit}${count === 1 ? "" : "s"}`;
  if (days < 30) return say(days, "day");
  if (days < 350) return say(Math.round(days / 30.4), "month");
  return say(Math.round(days / 365), "year");
}

const byPath = (a: ReviewedNote, b: ReviewedNote) =>
  a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
const withNotes = (data: ReviewData, notes: ReviewedNote[]): ReviewData => ({
  ...data,
  notes: notes.sort(byPath),
});

export const reviewOf = (data: ReviewData, path: string) =>
  data.notes.find((note) => note.path === path);

/** A new note comes back tomorrow, because it was just open. */
export function addToReview(
  data: ReviewData,
  path: string,
  today: string,
): ReviewData {
  return reviewOf(data, path)
    ? data
    : withNotes(data, [
        ...data.notes,
        { path, due: moveDay(today, 1), days: 0 },
      ]);
}

const isUnder = (path: string, place: string) =>
  path === place || path.startsWith(`${place}/`);

/** Takes out a note, or all notes of a folder. */
export function removeFromReview(data: ReviewData, path: string): ReviewData {
  const notes = data.notes.filter((note) => !isUnder(note.path, path));
  return notes.length === data.notes.length ? data : withNotes(data, notes);
}

export function answerReview(
  data: ReviewData,
  path: string,
  answer: Answer,
  today: string,
): ReviewData {
  return withNotes(
    data,
    data.notes.map((note) => {
      if (note.path !== path) return note;
      const days = nextDays(note.days, answer);
      return { ...note, days, due: moveDay(today, days), last: today };
    }),
  );
}

/** Puts a schedule back, unless the note was answered again or taken out. */
export function undoAnswer(
  data: ReviewData,
  before: ReviewedNote,
  after: ReviewedNote,
): ReviewData {
  const now = reviewOf(data, before.path);
  if (now?.due !== after.due || now.days !== after.days) return data;
  return withNotes(
    data,
    data.notes.map((note) => (note === now ? before : note)),
  );
}

/** A schedule goes along when its note, or a folder around it, is moved. */
export function moveInReview(
  data: ReviewData,
  from: string,
  to: string,
): ReviewData {
  if (from === to || !data.notes.some(({ path }) => isUnder(path, from)))
    return data;
  const moved = data.notes
    .filter(({ path }) => isUnder(path, from))
    .map((note) => ({ ...note, path: to + note.path.slice(from.length) }));
  const taken = new Set(moved.map(({ path }) => path));
  // A schedule that a deleted note left at the new place is out of date.
  const others = data.notes.filter(
    ({ path }) => !isUnder(path, from) && !taken.has(path),
  );
  return withNotes(data, [...others, ...moved]);
}

/** Notes in Archive keep their schedule, but do not come back from there. */
export const activeReview = (data: ReviewData) =>
  data.notes.filter(({ path }) => !isArchivedPath(path));

/** Notes that are due, the ones that wait longest first. */
export const dueNotes = (data: ReviewData, today: string) =>
  activeReview(data)
    .filter(({ due }) => due <= today)
    .sort((a, b) => a.due.localeCompare(b.due) || byPath(a, b));

const isNote = (value: unknown): value is ReviewedNote => {
  const note = value as ReviewedNote | null;
  return (
    typeof note === "object" &&
    note !== null &&
    typeof note.path === "string" &&
    note.path !== "" &&
    typeof note.due === "string" &&
    isDay(note.due) &&
    Number.isSafeInteger(note.days) &&
    note.days >= 0 &&
    (note.last === undefined ||
      (typeof note.last === "string" && isDay(note.last)))
  );
};

/** Reads the file. It throws instead of losing what it does not understand. */
export function parseReview(raw: string): ReviewData {
  const data = JSON.parse(raw) as ReviewData | null;
  if (
    data?.version !== 1 ||
    !Array.isArray(data.notes) ||
    !data.notes.every(isNote) ||
    new Set(data.notes.map(({ path }) => path)).size !== data.notes.length
  )
    throw new Error("Invalid review data");
  return data;
}
