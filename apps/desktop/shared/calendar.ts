/** Events in iCalendar (`.ics`) files. Copper keeps the lines it doesn't know. */

import { RRule } from "rrule";
import {
  instantOf,
  localInstant,
  localWall,
  localZone,
  readZones,
  stamp,
  UTC,
  type Wall,
  wallIn,
  type Zone,
  type Zones,
  zoneBlocks,
  zoneLines,
  zoneNamed,
  zoneRules,
} from "./calendar-zones";
import { localDay } from "./local-day";

/**
 * Times are local, as `YYYY-MM-DDTHH:mm`. An event for whole days has only
 * `YYYY-MM-DD`, and its end is its last day.
 */
export interface EventDraft {
  title: string;
  start: string;
  end: string;
  /** An iCalendar rule such as `FREQ=WEEKLY`. */
  repeat: string | null;
  place: string;
  notes: string;
  /** Minutes before the start, or null without a reminder. */
  remind: number | null;
}

export interface CalendarEvent extends EventDraft {
  /** Vault path of the calendar file. */
  file: string;
  uid: string;
  /** Which event of a series this is, as its first planned time. */
  occurrence: string | null;
  /** A time zone that nothing explains. Its times are shown as they are. */
  unknownZone?: string;
}

export const isWholeDay = (time: string) => time.length === 10;
export const dayOf = (time: string) => time.slice(0, 10);

const DAY_MS = 86_400_000;
/** More of one series than anyone looks at in a view. */
const MOST = 1000;

const wallOf = (time: string): Wall =>
  Date.parse(isWholeDay(time) ? `${time}T00:00Z` : `${time.slice(0, 16)}Z`);
const textOf = (wall: Wall, whole: boolean) =>
  new Date(wall).toISOString().slice(0, whole ? 10 : 16);

/** Moves a day or a time by whole minutes. */
export const moveTime = (time: string, minutes: number) =>
  textOf(wallOf(time) + minutes * 60_000, isWholeDay(time));
export const minutesBetween = (from: string, to: string) =>
  Math.round((wallOf(to) - wallOf(from)) / 60_000);
export const moveDay = (day: string, days: number) =>
  textOf(wallOf(dayOf(day)) + days * DAY_MS, true);

/** 0 is Sunday. */
export const weekdayOf = (day: string) =>
  new Date(wallOf(dayOf(day))).getUTCDay();
/** The first day of the week around a day. Weeks start on Sunday. */
export const startOfWeek = (day: string) => moveDay(day, -weekdayOf(day));

/** The instant of a local time, for reminders. */
export const instantOfTime = (time: string) => localInstant(wallOf(time));

interface Property {
  name: string;
  params: Record<string, string>;
  value: string;
}

function readProperty(line: string): Property | null {
  let quoted = false;
  let colon = -1;
  const breaks: number[] = [];
  for (let at = 0; at < line.length; at += 1) {
    const char = line[at];
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === ";") breaks.push(at);
    else if (!quoted && char === ":") {
      colon = at;
      break;
    }
  }
  if (colon < 1) return null;
  const [name = "", ...params] = [0, ...breaks.map((at) => at + 1)].map(
    (from, index) => line.slice(from, breaks[index] ?? colon),
  );
  return {
    name: name.toUpperCase(),
    params: Object.fromEntries(
      params.map((param) => {
        const equal = param.indexOf("=");
        return [
          param.slice(0, equal).toUpperCase(),
          param.slice(equal + 1).replace(/^"|"$/g, ""),
        ];
      }),
    ),
    value: line.slice(colon + 1),
  };
}

const readText = (value: string) =>
  value.replace(/\\([\\;,nN])/g, (_, char: string) =>
    char.toLowerCase() === "n" ? "\n" : char,
  );
const writeText = (value: string) =>
  value.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

interface Moment {
  wall: Wall;
  whole: boolean;
  /** Null for a time that is the same on every clock. */
  zone: Zone | null;
}
function readMoment(
  value: string,
  params: Record<string, string>,
  zones: Zones,
) {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/i.exec(
    value.trim(),
  );
  if (!match) return null;
  const [year, month, day, hour = 0, minute = 0, second = 0] = match
    .slice(1, 7)
    .map((part) => (part === undefined ? undefined : Number(part)));
  const wall = Date.UTC(year ?? 0, (month ?? 1) - 1, day, hour, minute, second);
  if (Number.isNaN(wall)) return null;
  const moment: Moment = {
    wall,
    whole: match[4] === undefined,
    zone: match[7] ? UTC : params.TZID ? zoneNamed(params.TZID, zones) : null,
  };
  return moment;
}
function readDuration(value: string): number | null {
  const match =
    /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(
      value.trim(),
    );
  if (!match) return null;
  const [weeks = 0, days = 0, hours = 0, minutes = 0, seconds = 0] = match
    .slice(2)
    .map((part) => Number(part ?? 0));
  const minutesLong =
    ((weeks * 7 + days) * 24 + hours) * 60 + minutes + seconds / 60;
  return match[1] === "-" ? -minutesLong : minutesLong;
}

interface Block {
  /** First and last line, with BEGIN and END. */
  from: number;
  to: number;
  properties: Property[];
  alarms: { from: number; to: number; properties: Property[] }[];
  /** The zones that its file describes. */
  zones: Zones;
}

/** Long lines go on after a line break and a space. */
const unfold = (source: string) =>
  source
    .replace(/^\uFEFF/, "")
    .replace(/\r?\n[ \t]/g, "")
    .split(/\r?\n/);
/** Changes each time a file is written, also when the event stays the same. */
const VOLATILE = /^(?:DTSTAMP|CREATED|LAST-MODIFIED|SEQUENCE)[:;]/i;
/** A short name for a text, which is the same on every computer. */
function hashOf(text: string): string {
  let high = 0xdeadbeef;
  let low = 0x41c6ce57;
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    high = Math.imul(high ^ code, 2654435761);
    low = Math.imul(low ^ code, 1597334677);
  }
  high = Math.imul(high ^ (high >>> 16), 2246822507) ^ low;
  low = Math.imul(low ^ (low >>> 13), 3266489909) ^ high;
  return [high, low]
    .map((part) => (part >>> 0).toString(16).padStart(8, "0"))
    .join("");
}

/**
 * The lines of a file. An event without an id gets one from its own lines, so
 * that it is the same at each reading, and stays once Copper writes the file.
 */
function linesOf(source: string): string[] {
  const lines = unfold(source);
  const counts = new Map<string, number>();
  const next: string[] = [];
  let begin = -1;
  let alarm = false;
  let known = false;
  for (const line of lines) {
    const mark = line.trim().toUpperCase();
    next.push(line);
    if (mark === "BEGIN:VEVENT") {
      begin = next.length;
      alarm = false;
      known = false;
    } else if (begin < 0) continue;
    // An alarm can have an id of its own.
    else if (mark === "BEGIN:VALARM") alarm = true;
    else if (mark === "END:VALARM") alarm = false;
    else if (!alarm && /^UID[:;]/.test(mark)) {
      if (readProperty(line)?.value.trim()) known = true;
      else next.pop();
    } else if (mark === "END:VEVENT") {
      if (!known) {
        const id = hashOf(
          next
            .slice(begin)
            .filter((own) => !VOLATILE.test(own.trim()))
            .join("\n"),
        );
        // Two events can say exactly the same.
        const count = (counts.get(id) ?? 0) + 1;
        counts.set(id, count);
        next.splice(
          begin,
          0,
          `UID:copper-${id}${count > 1 ? `-${count}` : ""}`,
        );
      }
      begin = -1;
    }
  }
  return next;
}
function fold(line: string): string {
  const encoder = new TextEncoder();
  if (line.length < 73 && encoder.encode(line).length <= 73) return line;
  const parts: string[] = [];
  let part = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 73) {
      parts.push(part);
      part = "";
      size = 0;
    }
    part += char;
    size += bytes;
  }
  return [...parts, part].join("\r\n ");
}
const join = (lines: readonly string[]) =>
  `${withZones(lines)
    .filter((line) => line.trim())
    .map(fold)
    .join("\r\n")}\r\n`;

/** Describes each zone that events use. Many apps don't know them by name. */
function withZones(lines: readonly string[]): string[] {
  const years = new Map<string, number>();
  const blocks = blocksOf(lines);
  for (const { properties } of blocks)
    for (const { params, value } of properties)
      if (params.TZID)
        years.set(
          params.TZID,
          Math.min(
            years.get(params.TZID) ?? Number.POSITIVE_INFINITY,
            Number(value.slice(0, 4)) || Number.POSITIVE_INFINITY,
          ),
        );
  const described = readZones(lines);
  const now = new Date().getFullYear();
  const added = [...years].flatMap(([name, year]) =>
    described.has(name) || zoneNamed(name).unknown || name === "UTC"
      ? []
      : zoneLines(
          name,
          Math.min(Math.max(year, 1970), now),
          Math.max(now, Number.isFinite(year) ? year : now) + 5,
        ),
  );
  const at = blocks[0]?.from ?? 0;
  return [...lines.slice(0, at), ...added, ...lines.slice(at)];
}

function blocksOf(lines: readonly string[]): Block[] {
  const zones = readZones(lines);
  const blocks: Block[] = [];
  let block: Block | null = null;
  let alarm: Block["alarms"][number] | null = null;
  for (const [at, line] of lines.entries()) {
    const mark = line.trim().toUpperCase();
    if (mark === "BEGIN:VEVENT")
      block = { from: at, to: at, properties: [], alarms: [], zones };
    else if (!block) continue;
    else if (mark === "END:VEVENT") {
      blocks.push({ ...block, to: at });
      block = null;
      alarm = null;
    } else if (mark === "BEGIN:VALARM")
      alarm = { from: at, to: at, properties: [] };
    else if (mark === "END:VALARM") {
      if (alarm) block.alarms.push({ ...alarm, to: at });
      alarm = null;
    } else {
      const property = readProperty(line);
      if (property) (alarm ?? block).properties.push(property);
    }
  }
  return blocks;
}

const first = (block: { properties: Property[] }, name: string) =>
  block.properties.find((property) => property.name === name);
const momentOf = (block: Block, name: string) => {
  const property = first(block, name);
  return property
    ? readMoment(property.value, property.params, block.zones)
    : null;
};
const uidOf = (block: Block) => first(block, "UID")?.value.trim() ?? "";

function remindOf(block: Block): number | null {
  for (const alarm of block.alarms) {
    const trigger = first(alarm, "TRIGGER");
    const minutes = trigger && readDuration(trigger.value);
    if (minutes !== null && minutes !== undefined && minutes <= 0)
      return Math.round(Math.abs(minutes));
  }
  return null;
}

/** One name for each time of a series, whatever zone it is written in. */
const keyOf = ({ wall, whole, zone }: Moment) =>
  whole ? stamp(wall, true) : `${stamp(instantOf(zone, wall))}Z`;

function lengthOf(block: Block, start: Moment): number {
  const end = momentOf(block, "DTEND");
  if (end)
    return Math.max(
      0,
      start.whole
        ? end.wall - start.wall
        : instantOf(end.zone, end.wall) - instantOf(start.zone, start.wall),
    );
  const duration = first(block, "DURATION");
  const minutes = duration ? readDuration(duration.value) : null;
  return minutes ? Math.max(0, minutes * 60_000) : start.whole ? DAY_MS : 0;
}

function eventOf(
  file: string,
  block: Block,
  start: Moment,
  length: number,
  occurrence: string | null,
  repeat: string | null,
): CalendarEvent {
  const wall = start.whole
    ? start.wall
    : localWall(instantOf(start.zone, start.wall));
  return {
    file,
    uid: uidOf(block),
    title: readText(first(block, "SUMMARY")?.value ?? "") || "Event",
    start: textOf(wall, start.whole),
    end: textOf(
      start.whole ? wall + Math.max(0, length - DAY_MS) : wall + length,
      start.whole,
    ),
    repeat,
    place: readText(first(block, "LOCATION")?.value ?? ""),
    notes: readText(first(block, "DESCRIPTION")?.value ?? ""),
    remind: remindOf(block),
    occurrence,
    ...(start.zone?.unknown ? { unknownZone: start.zone.name } : {}),
  };
}

const UNTIL = /;?UNTIL=(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/i;
/** A rule and its last day, which has a field of its own. */
export function splitRepeat(repeat: string | null) {
  const match = UNTIL.exec(repeat ?? "");
  const day = match?.slice(1, 4).join("-") ?? "";
  return {
    rule: (repeat ?? "").replace(UNTIL, "").replace(/^;/, ""),
    until: match?.[7]
      ? localDay(new Date(`${day}T${match.slice(4, 7).join(":")}Z`))
      : day,
  };
}
export function joinRepeat(rule: string, until: string, whole: boolean) {
  if (!rule) return null;
  if (!until) return rule;
  // Everything on the last day still belongs to the series.
  const last = whole
    ? until.replaceAll("-", "")
    : `${stamp(instantOfTime(`${until}T23:59`))}Z`;
  return `${rule.replace(/;?COUNT=\d+/i, "")};UNTIL=${last}`;
}

/** Writes the last day as a day or as a time, like the events have it. */
function withUntilLike(repeat: string | null, whole: boolean): string | null {
  const { rule, until } = splitRepeat(repeat);
  const isDay = !/UNTIL=\d{8}T/i.test(repeat ?? "");
  return until && isDay !== whole ? joinRepeat(rule, until, whole) : repeat;
}

function readRule(value: string | undefined, start: Moment): RRule | null {
  if (!value) return null;
  try {
    const options = RRule.parseString(value);
    // Nothing in a calendar happens each second, and it would never end.
    if (options.freq === undefined || options.freq > RRule.HOURLY) return null;
    if (options.until && /UNTIL=\d{8}T\d{6}Z/i.test(value) && !start.whole) {
      const until = options.until.getTime();
      options.until = new Date(
        start.zone ? wallIn(start.zone, until) : localWall(until),
      );
    } else if (options.until && !start.whole && !/UNTIL=\d{8}T/i.test(value))
      // A last day without a time counts to its end.
      options.until = new Date(options.until.getTime() + DAY_MS - 1000);
    return new RRule({ ...options, tzid: null, dtstart: new Date(start.wall) });
  } catch {
    return null;
  }
}

const ruleOf = (block: Block, start: Moment) =>
  readRule(first(block, "RRULE")?.value, start);

/** More events than this are not counted one by one. */
const COUNTED = 10_000;
/** Ends a series that moved after as many events as it had before. */
function withMovedUntil(
  repeat: string,
  old: { rule: string; start: Moment },
  start: Moment,
): string {
  const { rule } = splitRepeat(repeat);
  const before = readRule(old.rule, old.start);
  const until = before?.options.until;
  if (!before || !until) return repeat;
  const count = before.all((_, at) => at < COUNTED).length;
  const last =
    count < COUNTED
      ? readRule(`${rule};COUNT=${count}`, start)?.all().at(-1)?.getTime()
      : until.getTime() + start.wall - old.start.wall;
  if (!count || last === undefined) return repeat;
  const written = start.whole
    ? stamp(last, true)
    : start.zone
      ? `${stamp(instantOf(start.zone, last))}Z`
      : stamp(last);
  return `${rule};UNTIL=${written}`;
}

/** A last day before the first event would hide the whole series. */
function assertHappens(repeat: string | null, start: Moment) {
  if (!splitRepeat(repeat).until) return;
  const rule = readRule(repeat ?? undefined, start);
  if (rule && !rule.all((_, at) => at < 1).length)
    throw new Error("The last day is before the first event");
}

/** Dates that a series has besides its rule. */
const extraDates = (block: Block): Moment[] =>
  block.properties.flatMap((property) =>
    property.name === "RDATE"
      ? property.value.split(",").flatMap((value) => {
          const day = readMoment(startOf(value), property.params, block.zones);
          return day ? [day] : [];
        })
      : [],
  );
/** An extra date can be written with its end, which Copper doesn't show. */
const startOf = (value: string) => value.split("/")[0] ?? "";

/** The events of a file that touch the days from `from` to `to`. */
export function eventsBetween(
  source: string,
  file: string,
  from: string,
  to: string,
): CalendarEvent[] {
  const all = blocksOf(linesOf(source));
  const blocks = all.filter(
    (block) => first(block, "STATUS")?.value !== "CANCELLED",
  );
  const moved = new Map<string, Set<string>>();
  for (const block of all) {
    const id = momentOf(block, "RECURRENCE-ID");
    if (!id) continue;
    const uid = uidOf(block);
    moved.set(uid, (moved.get(uid) ?? new Set()).add(keyOf(id)));
  }
  const inside = (event: CalendarEvent) =>
    dayOf(event.start) <= to && dayOf(event.end) >= from;
  return blocks.flatMap((block) => {
    const start = momentOf(block, "DTSTART");
    if (!start) return [];
    const length = lengthOf(block, start);
    const id = momentOf(block, "RECURRENCE-ID");
    const rule = id ? null : ruleOf(block, start);
    const extra = id ? [] : extraDates(block);
    if (!rule && !extra.length) {
      const event = eventOf(
        file,
        block,
        start,
        length,
        id ? keyOf(id) : null,
        id
          ? (first(
              blocks.find(
                (other) =>
                  uidOf(other) === uidOf(block) &&
                  !first(other, "RECURRENCE-ID"),
              ) ?? block,
              "RRULE",
            )?.value ?? null)
          : null,
      );
      return inside(event) ? [event] : [];
    }
    const skipped = new Set(moved.get(uidOf(block)));
    for (const property of block.properties)
      if (property.name === "EXDATE")
        for (const value of property.value.split(",")) {
          const day = readMoment(value, property.params, block.zones);
          if (day) skipped.add(keyOf(day));
        }
    // A zone can move a time by a day at most.
    const times = rule
      ? rule.between(
          new Date(wallOf(from) - length - DAY_MS),
          new Date(wallOf(to) + 2 * DAY_MS),
          true,
          (_, count) => count < MOST,
        )
      : [new Date(start.wall)];
    return [
      ...times.map((time): Moment => ({ ...start, wall: time.getTime() })),
      ...extra,
    ].flatMap((time) => {
      const key = keyOf(time);
      if (skipped.has(key)) return [];
      // An extra date can be one that the rule has too.
      skipped.add(key);
      const event = eventOf(
        file,
        block,
        time,
        length,
        key,
        first(block, "RRULE")?.value ?? null,
      );
      return inside(event) ? [event] : [];
    });
  });
}

const lastLine = (lines: readonly string[]) =>
  lines.map((line) => line.trim().toUpperCase()).lastIndexOf("END:VCALENDAR");

const HEAD = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//Copper//Calendar//EN",
  "CALSCALE:GREGORIAN",
];

const zoneParameter = (name: string) =>
  /[:;,]/.test(name) ? `"${name}"` : name;

/** A repeated time keeps its zone, so that it stays at the same hour. */
function writeMoment(
  name: string,
  time: string,
  zone: Zone | null | undefined,
): string {
  if (isWholeDay(time))
    return `${name};VALUE=DATE:${stamp(wallOf(time), true)}`;
  const instant = instantOfTime(time);
  if (zone === null) return `${name}:${stamp(wallOf(time))}`;
  if (!zone || zone.name === "UTC" || zone.unknown)
    return `${name}:${stamp(instant)}Z`;
  return `${name};TZID=${zoneParameter(zone.name)}:${stamp(wallIn(zone, instant))}`;
}

/** The same time as a moment in the zone it is written in. */
const momentFor = (time: string, zone: Zone | null | undefined): Moment => {
  const whole = isWholeDay(time);
  return {
    wall:
      whole || zone === null
        ? wallOf(time)
        : wallIn(zone ?? UTC, instantOfTime(time)),
    whole,
    zone: whole ? null : (zone ?? (zone === null ? null : UTC)),
  };
};

function alarmLines(minutes: number, title: string) {
  return [
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${writeText(title)}`,
    `TRIGGER:-PT${minutes}M`,
    "END:VALARM",
  ];
}

function linesFor(
  draft: EventDraft,
  zone: Zone | null | undefined,
): Record<string, string | null> {
  const whole = isWholeDay(draft.start);
  return {
    SUMMARY: `SUMMARY:${writeText(draft.title)}`,
    DTSTART: writeMoment("DTSTART", draft.start, zone),
    DTEND: writeMoment(
      "DTEND",
      whole ? moveDay(draft.end, 1) : draft.end,
      zone,
    ),
    DURATION: null,
    LOCATION: draft.place ? `LOCATION:${writeText(draft.place)}` : null,
    DESCRIPTION: draft.notes ? `DESCRIPTION:${writeText(draft.notes)}` : null,
  };
}

export function addEvent(
  source: string,
  uid: string,
  draft: EventDraft,
  now = Date.now(),
): string {
  const lines = source.trim() ? linesOf(source) : [...HEAD, "END:VCALENDAR"];
  const repeat = withUntilLike(draft.repeat, isWholeDay(draft.start));
  const zone = repeat ? localZone() : undefined;
  const fields = linesFor(draft, zone);
  assertHappens(repeat, momentFor(draft.start, zone));
  const event = [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${stamp(now)}Z`,
    ...Object.values(fields).filter((line) => line !== null),
    ...(repeat ? [`RRULE:${repeat}`] : []),
    ...(draft.remind === null ? [] : alarmLines(draft.remind, draft.title)),
    "END:VEVENT",
  ];
  const end = lastLine(lines);
  if (end < 0) throw new Error("This is not a calendar file");
  lines.splice(end, 0, ...event);
  return join(lines);
}

/** Puts new lines into one event. A null removes a property. */
function rewrite(
  lines: string[],
  block: Block,
  fields: Record<string, string | null>,
  remind?: { minutes: number | null; title: string },
): string[] {
  const own = lines.slice(block.from, block.to + 1);
  const alarmsAt = new Set(
    block.alarms.flatMap(({ from, to }) =>
      Array.from({ length: to - from + 1 }, (_, at) => from - block.from + at),
    ),
  );
  const missing = new Map(Object.entries(fields));
  const kept = own.flatMap((line, at) => {
    if (at === 0 || at === own.length - 1) return [line];
    if (alarmsAt.has(at)) return remind ? [] : [line];
    const name = readProperty(line)?.name ?? "";
    if (!(name in fields)) return [line];
    const next = missing.get(name);
    missing.delete(name);
    return next ? [next] : [];
  });
  kept.splice(1, 0, ...[...missing.values()].filter((line) => line !== null));
  if (remind && remind.minutes !== null)
    kept.splice(-1, 0, ...alarmLines(remind.minutes, remind.title));
  return kept;
}

const DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
/** A weekly rule names its days, so they move with the first event. */
function shiftRule(rule: string, days: number): string {
  if (!days) return rule;
  const weekly = /FREQ=WEEKLY/i.test(rule);
  return rule
    .split(";")
    .flatMap((part) => {
      if (!/^BY(DAY|MONTHDAY|MONTH|YEARDAY|WEEKNO|SETPOS)=/i.test(part))
        return [part];
      if (!weekly || !/^BYDAY=/i.test(part)) return [];
      return [
        `BYDAY=${part
          .slice(6)
          .split(",")
          .map(
            (day) =>
              DAYS[(((DAYS.indexOf(day.trim()) + days) % 7) + 7) % 7] ?? day,
          )
          .join(",")}`,
      ];
    })
    .join(";");
}

const stampFields = (block: Block, now: number) => ({
  DTSTAMP: `DTSTAMP:${stamp(now)}Z`,
  "LAST-MODIFIED": `LAST-MODIFIED:${stamp(now)}Z`,
  SEQUENCE: `SEQUENCE:${(Number(first(block, "SEQUENCE")?.value) || 0) + 1}`,
});

function findBlocks(lines: string[], uid: string) {
  const blocks = blocksOf(lines).filter((block) => uidOf(block) === uid);
  const series = blocks.find((block) => !first(block, "RECURRENCE-ID"));
  const single = (key: string) =>
    blocks.find((block) => {
      const id = momentOf(block, "RECURRENCE-ID");
      return id !== null && keyOf(id) === key;
    });
  if (!blocks.length) throw new Error("This event is not in the file anymore");
  return { blocks, series, single };
}

function replaceBlocks(
  lines: string[],
  changes: readonly (readonly [Block, string[]])[],
) {
  const next = [...lines];
  for (const [block, own] of [...changes].sort((a, b) => b[0].from - a[0].from))
    next.splice(block.from, block.to - block.from + 1, ...own);
  return next;
}

/** The time of a series with this key, written like its first time. */
function occurrenceLine(name: string, series: Block, key: string): string {
  const start = momentOf(series, "DTSTART");
  if (!start || start.whole) return `${name};VALUE=DATE:${key}`;
  return `${name}:${key}`;
}

/**
 * Changes an event. For a series, `before` is the event that was shown: with
 * `only` just that one changes, or else all of them move the same way.
 */
export function changeEvent(
  source: string,
  before: Pick<CalendarEvent, "uid" | "occurrence" | "start">,
  draft: EventDraft,
  only: boolean,
  now = Date.now(),
): string {
  const lines = linesOf(source);
  const { blocks, series, single } = findBlocks(lines, before.uid);
  const own = before.occurrence ? single(before.occurrence) : series;
  const remindFor = (block: Block) =>
    remindOf(block) === draft.remind
      ? undefined
      : { minutes: draft.remind, title: draft.title };
  if (before.occurrence && (only || !series)) {
    if (own)
      return join(
        replaceBlocks(lines, [
          [
            own,
            rewrite(
              lines,
              own,
              { ...stampFields(own, now), ...linesFor(draft, undefined) },
              remindFor(own),
            ),
          ],
        ]),
      );
    if (!series) throw new Error("This event is not in the file anymore");
    // The copy keeps what Copper doesn't know, but not the rule.
    const copy = rewrite(
      lines,
      series,
      {
        ...stampFields(series, now),
        ...linesFor(draft, undefined),
        RRULE: null,
        EXDATE: null,
        RDATE: null,
        "RECURRENCE-ID": occurrenceLine(
          "RECURRENCE-ID",
          series,
          before.occurrence,
        ),
      },
      remindFor(series),
    );
    const next = [...lines];
    next.splice(series.to + 1, 0, ...copy);
    return join(next);
  }
  if (!series) throw new Error("This event is not in the file anymore");
  const began = momentOf(series, "DTSTART");
  if (!began) throw new Error("This event has no start");
  const firstTime = textOf(
    began.whole ? began.wall : localWall(instantOf(began.zone, began.wall)),
    began.whole,
  );
  const whole = isWholeDay(draft.start);
  const sameKind = whole === began.whole;
  // The other events of a series move as far as the one that was changed.
  const moved = before.occurrence
    ? minutesBetween(dayOf(before.start), dayOf(draft.start)) +
      (whole || !sameKind
        ? 0
        : minutesBetween(
            `2000-01-01T${before.start.slice(11)}`,
            `2000-01-01T${draft.start.slice(11)}`,
          ))
    : 0;
  const start = before.occurrence
    ? sameKind
      ? moveTime(firstTime, moved)
      : `${moveDay(firstTime, Math.round(moved / 1440))}${draft.start.slice(10)}`
    : draft.start;
  const end = moveTime(start, minutesBetween(draft.start, draft.end));
  const days = Math.round(
    minutesBetween(dayOf(firstTime), dayOf(start)) / 1440,
  );
  const oldRule = first(series, "RRULE")?.value ?? null;
  const old = splitRepeat(oldRule);
  const next = splitRepeat(draft.repeat);
  // The last day can change in the same step as the first one.
  const sameRule = draft.repeat !== null && next.rule === old.rule;
  const shifted = sameRule ? shiftRule(draft.repeat ?? "", days) : draft.repeat;
  const hasDates = extraDates(series).length > 0;
  /** Only the end of a rule ends a series. One of single dates has none. */
  const goesOn = shifted !== null || (oldRule === null && hasDates);
  const wasSeries = oldRule !== null || hasDates;
  const sameStart = sameKind && start === firstTime;
  const zone = goesOn
    ? began.whole ||
      began.zone?.unknown ||
      // Moving a series in UTC to a zone changes its times after a clock change.
      (began.zone === UTC && !(wasSeries && sameStart))
      ? localZone()
      : began.zone
    : undefined;
  const begins = momentFor(start, zone);
  const rule = withUntilLike(
    shifted && oldRule && sameRule && next.until === old.until
      ? start === firstTime
        ? shifted
        : withMovedUntil(shifted, { rule: oldRule, start: began }, begins)
      : shifted,
    whole,
  );
  if (rule !== oldRule && !hasDates) assertHappens(rule, begins);
  const length = lengthOf(series, began);
  /** Times that did not change stay as the file has them, with their zone. */
  const sameTimes =
    sameStart &&
    wasSeries === goesOn &&
    minutesBetween(start, end) ===
      Math.max(0, whole ? length - DAY_MS : length) / 60_000;
  const shift = (property: Property, block: Block) => {
    const times = property.value.split(",").flatMap((value) => {
      const moment = readMoment(startOf(value), property.params, block.zones);
      if (!moment) return [];
      const time = textOf(
        moment.whole
          ? moment.wall
          : localWall(instantOf(moment.zone, moment.wall)),
        moment.whole,
      );
      const next = sameKind
        ? moveTime(time, moved || minutesBetween(firstTime, start))
        : `${moveDay(time, days)}${start.slice(10)}`;
      return [writeMoment(property.name, next, undefined).split(":")[1] ?? ""];
    });
    return `${property.name}${whole ? ";VALUE=DATE" : ""}:${times.join(",")}`;
  };
  const changes = blocks.map((block): readonly [Block, string[]] => {
    const id = first(block, "RECURRENCE-ID");
    if (id && sameStart) return [block, lines.slice(block.from, block.to + 1)];
    if (id)
      return [
        block,
        rewrite(lines, block, { "RECURRENCE-ID": shift(id, block) }),
      ];
    /** All skipped or extra dates in one line, or none when the series ends. */
    const dates = (name: string) => {
      const own = block.properties.filter((property) => property.name === name);
      if (!own.length) return {};
      const all = own.map((property) => {
        const line = shift(property, block);
        return line.slice(line.indexOf(":") + 1);
      });
      return {
        [name]: goesOn
          ? `${name}${whole ? ";VALUE=DATE" : ""}:${all.join(",")}`
          : null,
      };
    };
    const {
      DTSTART: _start,
      DTEND: _end,
      DURATION: _length,
      ...words
    } = linesFor({ ...draft, start, end }, zone);
    return [
      block,
      rewrite(
        lines,
        block,
        {
          ...stampFields(block, now),
          ...(sameTimes ? words : linesFor({ ...draft, start, end }, zone)),
          RRULE: rule ? `RRULE:${rule}` : null,
          ...(sameStart && goesOn
            ? {}
            : { ...dates("EXDATE"), ...dates("RDATE") }),
        },
        remindFor(block),
      ),
    ];
  });
  return join(
    replaceBlocks(
      lines,
      // A series that ends has no other events to change.
      goesOn
        ? changes
        : changes.map(([block, own]) =>
            block === series ? [block, own] : [block, []],
          ),
    ),
  );
}

/** Removes an event, a whole series, or one event of a series. */
export function removeEvent(
  source: string,
  { uid, occurrence }: Pick<CalendarEvent, "uid" | "occurrence">,
  only: boolean,
): string {
  const lines = linesOf(source);
  const { blocks, series, single } = findBlocks(lines, uid);
  if (!only || !occurrence)
    return join(
      replaceBlocks(
        lines,
        blocks.map((block) => [block, []] as const),
      ),
    );
  const own = single(occurrence);
  const changes: [Block, string[]][] = own ? [[own, []]] : [];
  if (series) {
    const event = lines.slice(series.from, series.to + 1);
    event.splice(1, 0, occurrenceLine("EXDATE", series, occurrence));
    changes.push([series, event]);
  }
  return join(replaceBlocks(lines, changes));
}

export function isCalendarText(source: string): boolean {
  return /^\s*BEGIN:VCALENDAR\s*$/im.test(source);
}
export const countEvents = (source: string) =>
  new Set(blocksOf(linesOf(source)).map(uidOf)).size;

/**
 * The name under which a zone can be in a file. Two programs can give one name
 * to zones that differ, and then the second one gets a number.
 */
function freeZoneName(
  lines: readonly string[],
  zone: { name: string; lines: readonly string[] },
): { id: string; free: boolean } {
  const there = new Map(
    zoneBlocks(lines).map((block) => [block.name, zoneRules(block.lines)]),
  );
  const own = zoneRules(zone.lines);
  for (let count = 1; ; count += 1) {
    const id = count === 1 ? zone.name : `${zone.name} ${count}`;
    const rules = there.get(id);
    if (rules === undefined) return { id, free: true };
    // A name that every computer knows means the same everywhere.
    if (rules === own || !zoneNamed(id).unknown) return { id, free: false };
  }
}
/** Writes a line of an event with the new name of its zone. */
function inZone(line: string, names: ReadonlyMap<string, string>): string {
  const old = readProperty(line)?.params.TZID;
  const next = old === undefined ? undefined : names.get(old);
  return next === undefined || next === old
    ? line
    : line.replace(
        /;TZID=("[^"]*"|[^;:]*)/i,
        () => `;TZID=${zoneParameter(next)}`,
      );
}

/** Adds the events of a file to another. The same event is replaced. */
export function mergeCalendars(into: string, sources: readonly string[]) {
  let lines = into.trim() ? linesOf(into) : [...HEAD, "END:VCALENDAR"];
  for (const source of sources) {
    const from = linesOf(source);
    const blocks = blocksOf(from);
    const taken = new Set(blocks.map(uidOf));
    lines = replaceBlocks(
      lines,
      blocksOf(lines).flatMap((block) =>
        taken.has(uidOf(block)) ? [[block, []] as const] : [],
      ),
    );
    const zones: string[] = [];
    const names = new Map<string, string>();
    for (const zone of zoneBlocks(from)) {
      const name = freeZoneName([...lines, ...zones], zone);
      names.set(zone.name, name.id);
      if (name.free)
        zones.push(
          "BEGIN:VTIMEZONE",
          ...zone.lines.map((line) =>
            /^TZID\b/i.test(line.trim()) ? `TZID:${name.id}` : line,
          ),
          "END:VTIMEZONE",
        );
    }
    const end = lastLine(lines);
    if (end < 0) throw new Error("This is not a calendar file");
    lines.splice(
      end,
      0,
      ...zones,
      ...blocks.flatMap((block) =>
        from.slice(block.from, block.to + 1).map((line) => inZone(line, names)),
      ),
    );
  }
  return join(lines);
}

/** What a rule means, in words. */
export function repeatLabel(repeat: string | null): string {
  if (!repeat) return "";
  try {
    const text = RRule.fromString(repeat).toText();
    return text.charAt(0).toUpperCase() + text.slice(1);
  } catch {
    return "Repeats";
  }
}
