import { localDay } from "./local-day";

/**
 * The search language of Copper. Vault search, live lists and saved views all
 * read it. A note has to match every part; `OR` between two parts accepts either.
 */
export type NameFilter =
  | "tag"
  | "folder"
  | "name"
  | "heading"
  | "links-to"
  | "linked-from";
export const HAS_VALUES = [
  "todo",
  "done",
  "link",
  "image",
  "tag",
  "property",
] as const;
export type HasValue = (typeof HAS_VALUES)[number];
export type PropertyTest =
  | "exists"
  | "~"
  | "="
  | "!="
  | "<"
  | "<="
  | ">"
  | ">=";
export type DateTest = "before" | "after" | "on" | "changed";

export type QueryClause = { not: boolean } & (
  | { kind: "text"; value: string; phrase: boolean }
  | { kind: NameFilter; value: string }
  | { kind: "has"; value: HasValue }
  | { kind: "prop"; name: string; test: PropertyTest; value: string }
  | { kind: "date"; test: DateTest; value: string }
);

export interface NoteQuery {
  /** Every group has to match, with any one of its clauses. */
  groups: QueryClause[][];
  sort?: { field: string; descending: boolean };
  /** Parts that look like filters but can't be read. They count as text. */
  unread: string[];
}

const NAMES: Record<string, NameFilter> = {
  tag: "tag",
  folder: "folder",
  path: "folder",
  in: "folder",
  name: "name",
  title: "name",
  heading: "heading",
  "links-to": "links-to",
  "linked-from": "linked-from",
};
const DATES: Record<string, DateTest> = {
  before: "before",
  after: "after",
  on: "on",
  changed: "changed",
};
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SPAN = /^(\d{1,4})(h|d|w|m|y)$/;
const TESTS = /^(!=|<=|>=|=|<|>|~)/;

interface Part {
  raw: string;
  not: boolean;
  /** A filter name with its colon, such as `tag`. */
  key: string;
  value: string;
  quoted: boolean;
}

/** Splits at spaces outside quotes. An open quote runs to the end. */
function partsOf(text: string): Part[] {
  const parts: Part[] = [];
  for (const [raw] of text.matchAll(/(?:"[^"]*(?:"|$)|[^\s"])+/g)) {
    const not = raw.length > 1 && raw.startsWith("-");
    const body = not ? raw.slice(1) : raw;
    const key = /^([a-z][a-z-]*):(?=.)/i.exec(body)?.[1].toLowerCase() ?? "";
    const known =
      key === "has" ||
      key === "prop" ||
      key === "sort" ||
      Object.hasOwn(NAMES, key) ||
      Object.hasOwn(DATES, key);
    const value = known ? body.slice(key.length + 1) : body;
    parts.push({
      raw,
      not,
      key: known ? key : "",
      value,
      quoted: value.startsWith('"'),
    });
  }
  return parts;
}

const unquote = (text: string) => text.replaceAll('"', "");

function propertyClause(value: string): QueryClause | null {
  const name = /^"([^"]+)"|^[^<>=!~"]+/.exec(value);
  if (!name) return null;
  const rest = value.slice(name[0].length);
  const test = TESTS.exec(rest)?.[1] as PropertyTest | undefined;
  if (rest && !test) return null;
  return {
    kind: "prop",
    not: false,
    name: unquote(name[0]).trim(),
    test: test ?? "exists",
    value: unquote(rest.slice(test?.length ?? 0)).trim(),
  };
}

function clauseOf(part: Part): QueryClause | null {
  const { key, not } = part;
  const value = unquote(part.value).trim();
  if (!key) return { kind: "text", not, value, phrase: part.quoted };
  if (!value) return null;
  if (key === "has")
    return HAS_VALUES.includes(value as HasValue)
      ? { kind: "has", not, value: value as HasValue }
      : null;
  if (key === "prop") {
    const clause = propertyClause(part.value);
    return clause && { ...clause, not };
  }
  const date = Object.hasOwn(DATES, key) ? DATES[key] : undefined;
  if (date) {
    const valid = date === "changed" ? SPAN.test(value) : isDay(value);
    return valid ? { kind: "date", not, test: date, value } : null;
  }
  return {
    kind: NAMES[key],
    not,
    value: key === "tag" ? value.replace(/^#/, "") : value,
  };
}

const isDay = (value: string) =>
  ["today", "yesterday"].includes(value) ||
  (DAY.test(value) && !Number.isNaN(Date.parse(value)));

export function parseNoteQuery(text: string): NoteQuery {
  const query: NoteQuery = { groups: [], unread: [] };
  let joining = false;
  for (const part of partsOf(text)) {
    if (part.raw === "OR") {
      joining = query.groups.length > 0;
      continue;
    }
    if (part.raw === "AND") continue;
    if (part.key === "sort" && !part.not) {
      const field = unquote(part.value);
      query.sort = {
        field: field.replace(/^-/, ""),
        descending: field.startsWith("-"),
      };
      continue;
    }
    let clause = clauseOf(part);
    if (!clause) {
      query.unread.push(part.raw);
      clause = {
        kind: "text",
        not: part.not,
        value: unquote(part.not ? part.raw.slice(1) : part.raw),
        phrase: false,
      };
    }
    // Punctuation on its own matches nothing, so it must not hide a note.
    if (clause.kind === "text" && !/[\p{L}\p{N}]/u.test(clause.value)) continue;
    if (joining) query.groups.at(-1)?.push(clause);
    else query.groups.push([clause]);
    joining = false;
  }
  return query;
}

const quote = (value: string) => {
  const plain = unquote(value);
  return /[\s<>=!~]/.test(plain) || !plain ? `"${plain}"` : plain;
};

export function formatClause(clause: QueryClause): string {
  const sign = clause.not ? "-" : "";
  switch (clause.kind) {
    case "text":
      return `${sign}${clause.phrase || /\s/.test(clause.value) || /^(OR|AND)$/.test(clause.value) ? `"${unquote(clause.value)}"` : clause.value}`;
    case "prop":
      return `${sign}prop:${quote(clause.name)}${clause.test === "exists" ? "" : `${clause.test}${quote(clause.value)}`}`;
    case "date":
      return `${sign}${clause.test}:${clause.value}`;
    default:
      return `${sign}${clause.kind}:${quote(clause.value)}`;
  }
}

export function formatNoteQuery({ groups, sort }: NoteQuery): string {
  return [
    ...groups.map((group) => group.map(formatClause).join(" OR ")),
    ...(sort
      ? [`sort:${quote(`${sort.descending ? "-" : ""}${sort.field}`)}`]
      : []),
  ].join(" ");
}

export const textClauses = ({ groups }: NoteQuery) =>
  groups.flat().flatMap((clause) => (clause.kind === "text" ? [clause] : []));

const HOUR = 3_600_000;
const SPANS = { h: HOUR, d: 24 * HOUR, w: 7 * 24 * HOUR } as const;

/** When a date filter starts and ends, in milliseconds. */
export function dateRange(
  test: DateTest,
  value: string,
  now = new Date(),
): [from: number, to: number] {
  if (test === "changed") {
    const [, amount = "0", unit = "d"] = SPAN.exec(value) ?? [];
    const start = new Date(now);
    if (unit === "m") start.setMonth(start.getMonth() - Number(amount));
    else if (unit === "y")
      start.setFullYear(start.getFullYear() - Number(amount));
    else
      start.setTime(
        start.getTime() - Number(amount) * SPANS[unit as keyof typeof SPANS],
      );
    return [start.getTime(), Number.POSITIVE_INFINITY];
  }
  const day = new Date(now);
  if (value === "yesterday") day.setDate(day.getDate() - 1);
  const start = DAY.test(value) ? value : localDay(day);
  const [year, month, date] = start.split("-").map(Number);
  const from = new Date(year, month - 1, date).getTime();
  const to = new Date(year, month - 1, date + 1).getTime();
  if (test === "before") return [Number.NEGATIVE_INFINITY, from];
  if (test === "after") return [to, Number.POSITIVE_INFINITY];
  return [from, to];
}

function compareValues(a: string, b: string): number {
  const left = Number(a);
  const right = Number(b);
  if (a && b && !Number.isNaN(left) && !Number.isNaN(right))
    return left - right;
  return a.localeCompare(b, undefined, { numeric: true });
}

/** Whether a property of a note passes. A list passes with any of its items. */
export function propertyPasses(
  properties: Record<string, unknown>,
  { name, test, value }: { name: string; test: PropertyTest; value: string },
): boolean {
  const key = Object.keys(properties).find(
    (item) => item.toLowerCase() === name.toLowerCase(),
  );
  const own = key === undefined ? undefined : properties[key];
  const values = (Array.isArray(own) ? own : [own])
    .filter((item) => item !== undefined && item !== null && item !== "")
    .map((item) => String(item).toLowerCase());
  if (test === "exists") return values.length > 0;
  const wanted = value.toLowerCase();
  if (test === "!=") return !values.includes(wanted);
  return values.some((item) => {
    const order = item === wanted ? 0 : compareValues(item, wanted);
    if (test === "~") return item.includes(wanted);
    if (test === "=") return item === wanted;
    if (test === "<") return order < 0;
    if (test === "<=") return order <= 0;
    if (test === ">") return order > 0;
    return order >= 0;
  });
}
