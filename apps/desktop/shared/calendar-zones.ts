/** Time zones of calendar files, by name or as a file describes them. */

import { RRule } from "rrule";

/** A wall clock time as if it were UTC, so that no zone changes it. */
export type Wall = number;
export interface Zone {
  name: string;
  /** Clock changes from the file, for a name that only its writer knows. */
  changes?: Change[];
  /** Nothing says what this zone is, so its times count as local. */
  unknown?: true;
}
interface Change {
  /** The instant from which the clock has another offset. */
  at: number;
  before: number;
  after: number;
}
export type Zones = ReadonlyMap<string, Zone>;

export const UTC: Zone = { name: "UTC" };
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

export const stamp = (wall: Wall, whole = false) =>
  new Date(wall)
    .toISOString()
    .replace(/[-:]|\.\d{3}Z$/g, "")
    .slice(0, whole ? 8 : 15);

const formats = new Map<string, Intl.DateTimeFormat | null>();
function formatOf(name: string) {
  let format = formats.get(name);
  if (format === undefined) {
    try {
      format = new Intl.DateTimeFormat("en-US", {
        timeZone: name,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      // Some programs name zones in a way of their own.
      format = null;
    }
    formats.set(name, format);
  }
  return format;
}

export function zoneNamed(name: string, zones?: Zones): Zone {
  if (name.toUpperCase() === "UTC") return UTC;
  if (formatOf(name)) return { name };
  return zones?.get(name) ?? { name, unknown: true };
}
export const localZone = () =>
  zoneNamed(Intl.DateTimeFormat().resolvedOptions().timeZone);

export const localWall = (instant: number): Wall =>
  instant - new Date(instant).getTimezoneOffset() * MINUTE_MS;
export const localInstant = (wall: Wall): number => {
  const date = new Date(wall);
  return new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
  ).getTime();
};

export function wallIn(zone: Zone, instant: number): Wall {
  if (zone.name === "UTC") return instant;
  if (zone.changes?.length) {
    const last = zone.changes.filter(({ at }) => at <= instant).at(-1);
    return instant + (last ? last.after : (zone.changes[0]?.before ?? 0));
  }
  const format = zone.unknown ? null : formatOf(zone.name);
  if (!format) return localWall(instant);
  const part = Object.fromEntries(
    format.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return Date.UTC(
    Number(part.year),
    Number(part.month) - 1,
    Number(part.day),
    Number(part.hour),
    Number(part.minute),
    Number(part.second),
  );
}
export function instantOf(zone: Zone | null, wall: Wall): number {
  if (!zone || zone.unknown) return localInstant(wall);
  if (zone.name === "UTC") return wall;
  // The offset can differ on the two sides of a clock change.
  let instant = wall - (wallIn(zone, wall) - wall);
  instant -= wallIn(zone, instant) - wall;
  return instant;
}

function readOffset(value = ""): number | null {
  const match = /^([+-])(\d{2})(\d{2})(\d{2})?$/.exec(value.trim());
  if (!match) return null;
  const [hours = 0, minutes = 0, seconds = 0] = match
    .slice(2)
    .map((part) => Number(part ?? 0));
  const length = ((hours * 60 + minutes) * 60 + seconds) * 1000;
  return match[1] === "-" ? -length : length;
}
function readWall(value: string): Wall | null {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/.exec(
    value.trim(),
  );
  if (!match) return null;
  const [year = 0, month = 1, ...rest] = match.slice(1).map(Number);
  return Date.UTC(year, month - 1, ...rest);
}

/** The first and last year in which a zone from a file is worked out. */
const FIRST = 1970;
const LAST = Date.UTC(2100, 0);

/** The clock changes of one STANDARD or DAYLIGHT part. */
function changesOf(part: readonly (readonly [string, string])[]): Change[] {
  const value = (name: string) => part.find(([own]) => own === name)?.[1];
  const before = readOffset(value("TZOFFSETFROM"));
  const after = readOffset(value("TZOFFSETTO"));
  const start = readWall(value("DTSTART") ?? "");
  if (before === null || after === null || start === null) return [];
  const walls = [
    start,
    ...part
      .filter(([name]) => name === "RDATE")
      .flatMap(([, list]) => list.split(",").map(readWall)),
  ].filter((wall) => wall !== null);
  const rule = value("RRULE");
  if (rule)
    try {
      const options = RRule.parseString(rule);
      if (options.freq === RRule.YEARLY) {
        // Some programs start their zones in 1601.
        const first = new Date(start);
        if (!options.count && first.getUTCFullYear() < FIRST)
          first.setUTCFullYear(FIRST);
        walls.push(
          ...new RRule({
            ...options,
            until: options.until && new Date(options.until.getTime() + before),
            tzid: null,
            dtstart: first,
          })
            .between(first, new Date(LAST), true)
            .map((date) => date.getTime()),
        );
      }
    } catch {
      // The start of the part still counts.
    }
  return walls.map((wall) => ({ at: wall - before, before, after }));
}

/** Files are read again for each view, and their zones stay the same. */
const known = new Map<string, Zone>();
/** The zones that a file describes. Takes its unfolded lines. */
export function readZones(lines: readonly string[]): Zones {
  const zones = new Map<string, Zone>();
  for (const { lines: own } of zoneBlocks(lines)) {
    const text = own.join("\n");
    let zone = known.get(text);
    if (!zone) {
      zone = readZone(own);
      if (known.size > 200) known.clear();
      known.set(text, zone);
    }
    if (zone.name) zones.set(zone.name, zone);
  }
  return zones;
}

/** The descriptions of zones in a file, without their BEGIN and END. */
export function zoneBlocks(lines: readonly string[]) {
  const blocks: { name: string; lines: string[] }[] = [];
  let from = -1;
  for (const [at, line] of lines.entries()) {
    const mark = line.trim().toUpperCase();
    if (mark === "BEGIN:VTIMEZONE") from = at;
    if (mark !== "END:VTIMEZONE" || from < 0) continue;
    const own = lines.slice(from + 1, at);
    from = -1;
    const name = own.map(zoneName).find(Boolean);
    if (name) blocks.push({ name, lines: own });
  }
  return blocks;
}
const zoneName = (line: string) =>
  /^TZID(?:;[^:]*)?:(.*)$/i.exec(line.trim())?.[1]?.trim();

/** What a description says about the clock, without names and dates of editing. */
export const zoneRules = (lines: readonly string[]) =>
  lines
    .map((line) => line.trim().toUpperCase())
    .filter((line) =>
      /^(BEGIN|END|DTSTART|TZOFFSETFROM|TZOFFSETTO|RRULE|RDATE)\b/.test(line),
    )
    .join("\n");
function readZone(lines: readonly string[]): Zone {
  let name = "";
  let part: [string, string][] = [];
  const changes: Change[] = [];
  for (const line of lines) {
    const [, field = "", value = ""] =
      /^([A-Za-z-]+)[^:]*:(.*)$/.exec(line.trim()) ?? [];
    const key = field.toUpperCase();
    if (key === "TZID") name = value.trim();
    else if (key === "BEGIN") part = [];
    else if (key === "END") changes.push(...changesOf(part));
    else part.push([key, value]);
  }
  return changes.length
    ? { name, changes: changes.sort((a, b) => a.at - b.at) }
    : { name, unknown: true };
}

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const writeOffset = (offset: number) => {
  const minutes = Math.round(Math.abs(offset) / MINUTE_MS);
  const two = (part: number) => String(part).padStart(2, "0");
  return `${offset < 0 ? "-" : "+"}${two(Math.floor(minutes / 60))}${two(minutes % 60)}`;
};

/** When the clocks of a zone change, looked up day by day. */
function clockChanges(zone: Zone, from: number, to: number): Change[] {
  const offset = (instant: number) => wallIn(zone, instant) - instant;
  const changes: Change[] = [];
  // Two changes are never closer than about a month.
  for (let start = from; start < to; start += 14 * DAY_MS) {
    let low = start;
    let high = start + 14 * DAY_MS;
    const before = offset(low);
    const after = offset(high);
    if (before === after) continue;
    while (high - low > MINUTE_MS) {
      const middle = Math.floor((low + high) / 2 / MINUTE_MS) * MINUTE_MS;
      if (offset(middle) === before) low = middle;
      else high = middle;
    }
    changes.push({ at: high, before, after });
  }
  return changes;
}

/** Which weekday of its month a day is: the 2nd, or the last as -1. */
function placesInMonth(wall: Wall): number[] {
  const date = new Date(wall);
  const day = date.getUTCDate();
  const length = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return [
    ...(day + 7 > length ? [-1] : []),
    ...(day <= 28 ? [Math.ceil(day / 7)] : []),
  ];
}

/**
 * Describes a named zone for apps that don't look names up. Clock changes that
 * go on in the same way are written as a rule, and the others one by one.
 */
export function zoneLines(name: string, from: number, to: number): string[] {
  const zone = zoneNamed(name);
  const start = Date.UTC(from - 1, 0);
  const end = Date.UTC(to + 1, 0);
  const changes = clockChanges(zone, start, end);
  const base = wallIn(zone, start) - start;
  const lowest = Math.min(base, ...changes.map(({ after }) => after));
  const part = (
    { at, before, after }: Change,
    more: readonly string[] = [],
  ) => {
    const kind = after > lowest ? "DAYLIGHT" : "STANDARD";
    return [
      `BEGIN:${kind}`,
      `DTSTART:${stamp(at + before)}`,
      `TZOFFSETFROM:${writeOffset(before)}`,
      `TZOFFSETTO:${writeOffset(after)}`,
      ...more,
      `END:${kind}`,
    ];
  };
  const alike = new Map<string, Change[]>();
  for (const change of changes) {
    const { at, before, after } = change;
    const wall = new Date(at + before);
    const key = [
      before,
      after,
      wall.getUTCMonth(),
      wall.getUTCDay(),
      stamp(at + before).slice(9),
    ].join();
    alike.set(key, [...(alike.get(key) ?? []), change]);
  }
  const parts = [...alike.values()].flatMap((group) => {
    // The newest years that follow one rule without a gap.
    const run: Change[] = [];
    let places = [-1, 1, 2, 3, 4];
    let year = to;
    for (const change of [...group].reverse()) {
      const wall = change.at + change.before;
      const still = placesInMonth(wall).filter((place) =>
        places.includes(place),
      );
      if (new Date(wall).getUTCFullYear() !== year || !still.length) break;
      places = still;
      run.unshift(change);
      year -= 1;
    }
    const [first] = run;
    if (!first || run.length < 3)
      return group.map((change) => ({ at: change.at, lines: part(change) }));
    const wall = new Date(first.at + first.before);
    const rule = `RRULE:FREQ=YEARLY;BYMONTH=${wall.getUTCMonth() + 1};BYDAY=${places[0]}${DAYS[wall.getUTCDay()]}`;
    return [
      ...group
        .slice(0, group.length - run.length)
        .map((change) => ({ at: change.at, lines: part(change) })),
      { at: first.at, lines: part(first, [rule]) },
    ];
  });
  const [first] = changes;
  if (!first || first.at > Date.UTC(from, 0))
    parts.push({
      at: start,
      lines: part({ at: start - base, before: base, after: base }),
    });
  return [
    "BEGIN:VTIMEZONE",
    `TZID:${name}`,
    ...parts.sort((a, b) => a.at - b.at).flatMap(({ lines }) => lines),
    "END:VTIMEZONE",
  ];
}
