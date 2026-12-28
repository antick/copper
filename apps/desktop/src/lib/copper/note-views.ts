import { localDay } from "../../../shared/local-day";
import type { PropertyScalar } from "../../../shared/moved-value";

export type PropertyValue = string | number | boolean | string[];

/** A note with the frontmatter values that lists can show and filter. */
export interface NoteRecord {
  path: string;
  title: string;
  snippet: string;
  tags: string[];
  mtimeNs: number;
  /** Vault path of the first image in the note. */
  image?: string;
  properties: Record<string, PropertyValue>;
}

/** How a saved search shows its notes. */
export type NoteViewMode = "list" | "table" | "board" | "cards";

/**
 * The note's title as a field. Records leave out a property of that name, so
 * it never stands for one of the note's own, as `name` could.
 */
export const TITLE_FIELD = "title";

/** Fields every note has, next to its own properties. */
export const NOTE_FIELDS = ["folder", "tags", "updated"] as const;

export const NOTE_TESTS = [
  { id: "is", label: "is" },
  { id: "is-not", label: "is not" },
  { id: "contains", label: "contains" },
  { id: "before", label: "is before" },
  { id: "after", label: "is after" },
  { id: "empty", label: "is empty" },
  { id: "not-empty", label: "is not empty" },
] as const;
export type NoteTest = (typeof NOTE_TESTS)[number]["id"];

export interface NoteFilter {
  property: string;
  test: NoteTest;
  value: string;
}

export interface NoteView {
  view?: NoteViewMode;
  /** Property that names the board columns. */
  groupBy?: string;
  sortBy?: string;
  descending?: boolean;
  /** Table columns after the name. */
  columns?: string[];
  /** Every filter has to match. */
  filters?: NoteFilter[];
}

export const DEFAULT_COLUMNS = ["status", "date", "tags", "folder", "updated"];
export const DEFAULT_GROUP = "status";
const MAX_COLUMNS = 20;
const MAX_FILTERS = 20;
const MAX_TEXT = 500;

const name = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim()
    ? value.trim().slice(0, MAX_TEXT)
    : undefined;

/** Keeps the well-formed parts of a stored view. */
export function normalizeNoteView(raw: Record<string, unknown>): NoteView {
  const groupBy = name(raw.groupBy);
  const sortBy = name(raw.sortBy);
  const columns = Array.isArray(raw.columns)
    ? [...new Set(raw.columns.flatMap((item) => name(item) ?? []))].slice(
        0,
        MAX_COLUMNS,
      )
    : undefined;
  const filters = (Array.isArray(raw.filters) ? raw.filters : [])
    .flatMap((item: Record<string, unknown> | null): NoteFilter[] => {
      const property = name(item?.property);
      const test = NOTE_TESTS.find(({ id }) => id === item?.test)?.id;
      if (!property || !test) return [];
      const value = typeof item?.value === "string" ? item.value : "";
      return [{ property, test, value: value.slice(0, MAX_TEXT) }];
    })
    .slice(0, MAX_FILTERS);
  return {
    ...(raw.view === "table" || raw.view === "board" || raw.view === "cards"
      ? { view: raw.view }
      : {}),
    ...(groupBy ? { groupBy } : {}),
    ...(sortBy ? { sortBy } : {}),
    ...(raw.descending === true ? { descending: true } : {}),
    ...(columns ? { columns } : {}),
    ...(filters.length ? { filters } : {}),
  };
}

export function noteFolder(path: string): string {
  return path.split("/").slice(0, -1).join("/");
}

const dayOf = (mtimeNs: number) => localDay(new Date(mtimeNs / 1_000_000));

/** The values of a field, as text. A list has one for each item. */
export function noteValues(note: NoteRecord, property: string): string[] {
  if (property === TITLE_FIELD) return [note.title];
  if (property === "folder") return [noteFolder(note.path)].filter(Boolean);
  if (property === "tags") return note.tags;
  if (property === "updated") return [dayOf(note.mtimeNs)];
  const value = Object.hasOwn(note.properties, property)
    ? note.properties[property]
    : undefined;
  if (value === undefined || value === "") return [];
  return (Array.isArray(value) ? value : [value]).map(String).filter(Boolean);
}

function passes(note: NoteRecord, filter: NoteFilter): boolean {
  const values = noteValues(note, filter.property).map((item) =>
    item.toLowerCase(),
  );
  const wanted = filter.value.trim().toLowerCase();
  if (filter.test === "empty") return values.length === 0;
  if (filter.test === "not-empty") return values.length > 0;
  // A filter that is still being written does not hide everything.
  if (!wanted) return true;
  const same = (value: string) =>
    value === wanted ||
    (filter.property === "folder" && value.startsWith(`${wanted}/`));
  switch (filter.test) {
    case "is":
      return values.some(same);
    case "is-not":
      return !values.some(same);
    case "contains":
      return values.some((value) => value.includes(wanted));
    case "before":
      return values.some((value) => compare(value, wanted) < 0);
    case "after":
      return values.some((value) => compare(value, wanted) > 0);
  }
}

function compare(a: string, b: string): number {
  const left = Number(a);
  const right = Number(b);
  if (a && b && !Number.isNaN(left) && !Number.isNaN(right))
    return left - right;
  return a.localeCompare(b, undefined, { numeric: true });
}

/** Filters and sorts notes. Notes without a value to sort by come last. */
export function applyNoteView(
  notes: readonly NoteRecord[],
  view: NoteView,
): NoteRecord[] {
  const filters = view.filters ?? [];
  const found = notes.filter((note) =>
    filters.every((filter) => passes(note, filter)),
  );
  const { sortBy } = view;
  const direction = view.descending ? -1 : 1;
  if (!sortBy) return found.sort((a, b) => b.mtimeNs - a.mtimeNs);
  if (sortBy === "updated")
    return found.sort((a, b) => (a.mtimeNs - b.mtimeNs) * direction);
  return found.sort((a, b) => {
    const left = noteValues(a, sortBy).join(", ");
    const right = noteValues(b, sortBy).join(", ");
    if (!left || !right) return left ? -1 : right ? 1 : 0;
    return compare(left, right) * direction || a.title.localeCompare(b.title);
  });
}

export interface NoteGroup {
  /** Empty for notes without a value. */
  value: string;
  notes: NoteRecord[];
}

/** Common stages of work in the order they happen. */
const STAGES = [
  "idea",
  "backlog",
  "todo",
  "draft",
  "planned",
  "active",
  "in progress",
  "in_progress",
  "waiting",
  "review",
  "done",
  "completed",
  "archived",
];

/**
 * Splits notes into board columns. A note with several values, such as tags,
 * is in the column of its first one, so it never appears twice.
 */
export function groupNotes(
  notes: readonly NoteRecord[],
  property: string,
  /** Values that keep a column when no note has them. */
  known: Iterable<string> = [],
): NoteGroup[] {
  const groups = new Map<string, NoteGroup>(
    [...known].map((value) => [value, { value, notes: [] }]),
  );
  for (const note of notes) {
    const value = noteValues(note, property)[0] ?? "";
    const group = groups.get(value);
    if (group) group.notes.push(note);
    else groups.set(value, { value, notes: [note] });
  }
  const stage = (value: string) => {
    const at = STAGES.indexOf(value.toLowerCase());
    return at < 0 ? STAGES.length : at;
  };
  return [...groups.values()].sort((a, b) => {
    if (!a.value || !b.value) return a.value ? -1 : b.value ? 1 : 0;
    return stage(a.value) - stage(b.value) || compare(a.value, b.value);
  });
}

/** Whether moving a card to another column can change the note's property. */
export function canGroupChange(property: string): boolean {
  return !(NOTE_FIELDS as readonly string[]).includes(property);
}

/** A column's value as its notes write it, so a number stays a number. */
export function columnValue(
  notes: readonly NoteRecord[],
  property: string,
  value: string,
): PropertyScalar {
  for (const note of notes) {
    const own = note.properties[property];
    if (!Array.isArray(own) && String(own ?? "") === value && value)
      return own as PropertyScalar;
  }
  return value;
}

export interface PropertyUse {
  name: string;
  count: number;
  /** Values in use, the most common first. */
  values: { value: string; count: number }[];
}

/** Property names used in the Vault with their values, most used first. */
export function propertyUses(notes: readonly NoteRecord[]): PropertyUse[] {
  const uses = new Map<
    string,
    { count: number; values: Map<string, number> }
  >();
  for (const note of notes)
    for (const property of Object.keys(note.properties)) {
      const use = uses.get(property) ?? { count: 0, values: new Map() };
      use.count += 1;
      for (const value of noteValues(note, property))
        use.values.set(value, (use.values.get(value) ?? 0) + 1);
      uses.set(property, use);
    }
  const byCount =
    <T extends { count: number }>(label: (item: T) => string) =>
    (a: T, b: T) =>
      b.count - a.count || label(a).localeCompare(label(b));
  return [...uses]
    .map(([property, use]) => ({
      name: property,
      count: use.count,
      values: [...use.values]
        .map(([value, count]) => ({ value, count }))
        .sort(byCount((item) => item.value)),
    }))
    .sort(byCount((item) => item.name));
}
