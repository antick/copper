import fs from "node:fs";
import path from "node:path";
import {
  addEvent,
  type CalendarEvent,
  changeEvent,
  countEvents,
  type EventDraft,
  eventsBetween,
  isCalendarText,
  isWholeDay,
  mergeCalendars,
  removeEvent,
} from "../../shared/calendar";
import { CopperError } from "./errors";
import { createFile, readFile, saveFile } from "./files/service";
import { openIndex } from "./index/db";
import { resolveInVault } from "./path";

export interface EventNote {
  uid: string;
  path: string;
  title: string;
}
export interface CalendarList {
  events: CalendarEvent[];
  /** Every calendar file, also one without events in these days. */
  files: string[];
  /** Files that could not be read. */
  problems: string[];
  /** Notes that belong to an event, by their `event` property. */
  notes: EventNote[];
}

const NEW_EVENTS = "Events.ics";
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const isTime = (value: string) =>
  /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(value) &&
  !Number.isNaN(Date.parse(value));

export function calendarFiles(root: string, folder: string): string[] {
  const top = resolveInVault(root, folder);
  if (!fs.existsSync(top)) return [];
  return fs
    .readdirSync(top, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.ics$/i.test(entry.name))
    .map((entry) =>
      path
        .relative(top, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join("/"),
    )
    .filter((name) => !name.split("/").some((part) => part.startsWith(".")))
    .sort()
    .map((name) => `${folder}/${name}`);
}

/** Changes when a calendar is added, removed or written. */
export const calendarStamp = (root: string, folder: string): string =>
  calendarFiles(root, folder)
    .map((file) => {
      const { mtimeMs, size } = fs.statSync(resolveInVault(root, file));
      return `${file}:${mtimeMs}:${size}`;
    })
    .join("\n");

/** Reading a large calendar again for each view would be slow. */
const texts = new Map<string, { stamp: string; text: string }>();
function calendarText(root: string, file: string): string {
  const absolute = resolveInVault(root, file);
  const { mtimeMs, size } = fs.statSync(absolute);
  const stamp = `${mtimeMs}:${size}`;
  const known = texts.get(absolute);
  if (known?.stamp === stamp) return known.text;
  const [text] = readFile(root, file);
  if (!isCalendarText(text)) throw CopperError.invalid("Not a calendar");
  if (texts.size > 50) texts.clear();
  texts.set(absolute, { stamp, text });
  return text;
}

export function calendarEvents(
  root: string,
  folder: string,
  from: string,
  to: string,
): Omit<CalendarList, "notes"> {
  if (
    !isDay(from) ||
    !isDay(to) ||
    Date.parse(to) - Date.parse(from) > 400 * 86_400_000
  )
    throw CopperError.invalid("Invalid days");
  const files = calendarFiles(root, folder);
  const problems: string[] = [];
  const events = files.flatMap((file) => {
    try {
      return eventsBetween(calendarText(root, file), file, from, to);
    } catch {
      problems.push(file);
      return [];
    }
  });
  return { events, files, problems };
}

export function eventNotes(dbPath: string): EventNote[] {
  const db = openIndex(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT path, title, json_extract(frontmatter_json, '$.event') AS uid
         FROM files WHERE path NOT LIKE 'Archive/%'
           AND json_valid(frontmatter_json)
           AND json_extract(frontmatter_json, '$.event') IS NOT NULL
         ORDER BY path`,
      )
      .all() as { path: string; title: string; uid: unknown }[];
    return rows.map((row) => ({ ...row, uid: String(row.uid) }));
  } finally {
    db.close();
  }
}

function checked(draft: EventDraft): EventDraft {
  const title = draft.title.trim();
  if (!title) throw CopperError.invalid("An event needs a name");
  if (
    !isTime(draft.start) ||
    !isTime(draft.end) ||
    isWholeDay(draft.start) !== isWholeDay(draft.end) ||
    draft.end < draft.start
  )
    throw CopperError.invalid("The end is before the start");
  if (
    draft.repeat &&
    (/[\r\n:]/.test(draft.repeat) || !/^FREQ=/i.test(draft.repeat))
  )
    throw CopperError.invalid("Invalid repeat");
  if (
    draft.remind !== null &&
    !(Number.isInteger(draft.remind) && draft.remind >= 0)
  )
    throw CopperError.invalid("Invalid reminder");
  return { ...draft, title };
}

/** A calendar file in the folder for calendars, and nothing else. */
function calendarPath(root: string, folder: string, file: string): string {
  if (!calendarFiles(root, folder).includes(file))
    throw CopperError.notFound("This calendar is not in the Vault anymore");
  return file;
}

function edit(root: string, file: string, change: (text: string) => string) {
  const [text, { hash }] = readFile(root, file);
  let next: string;
  try {
    next = change(text);
  } catch (cause) {
    throw CopperError.invalid(
      cause instanceof Error ? cause.message : "Couldn’t change the event",
    );
  }
  saveFile(root, file, next, hash);
}

/** Adds an event to a calendar. Without a file it goes to `Events.ics`. */
export function createEvent(
  root: string,
  folder: string,
  draft: EventDraft,
  file?: string,
): { file: string; uid: string } {
  const event = checked(draft);
  const uid = crypto.randomUUID();
  const target = file
    ? calendarPath(root, folder, file)
    : `${folder}/${NEW_EVENTS}`;
  if (fs.existsSync(resolveInVault(root, target)))
    edit(root, target, (text) => addEvent(text, uid, event));
  else createFile(root, target, addEvent("", uid, event));
  return { file: target, uid };
}

export function updateEvent(
  root: string,
  folder: string,
  before: Pick<CalendarEvent, "file" | "uid" | "occurrence" | "start">,
  draft: EventDraft,
  only: boolean,
): void {
  const event = checked(draft);
  edit(root, calendarPath(root, folder, before.file), (text) =>
    changeEvent(text, before, event, only),
  );
}

export function deleteEvent(
  root: string,
  folder: string,
  event: Pick<CalendarEvent, "file" | "uid" | "occurrence">,
  only: boolean,
): void {
  edit(root, calendarPath(root, folder, event.file), (text) =>
    removeEvent(text, event, only),
  );
}

/** Copies a calendar into the Vault, or brings the one with its name up to date. */
export function importCalendar(
  root: string,
  folder: string,
  source: string,
): { file: string; events: number } {
  if (fs.statSync(source).size > 25 * 1024 * 1024)
    throw CopperError.invalid("The calendar is larger than 25 MB");
  const text = fs.readFileSync(source, "utf8");
  if (!isCalendarText(text))
    throw CopperError.invalid("This file is not a calendar");
  const file = `${folder}/${path.basename(source).replace(/\.ics$/i, "")}.ics`;
  if (fs.existsSync(resolveInVault(root, file)))
    edit(root, file, (into) => mergeCalendars(into, [text]));
  else createFile(root, file, text);
  return { file, events: countEvents(text) };
}

/** All events of the Vault as one file, for another calendar app. */
export function exportCalendars(root: string, folder: string): string {
  return mergeCalendars(
    "",
    calendarFiles(root, folder).flatMap((file) => {
      try {
        return [calendarText(root, file)];
      } catch {
        return [];
      }
    }),
  );
}
