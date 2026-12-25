import fs from "node:fs";
import type {
  AssistantRoutine,
  AssistantSource,
} from "../../../shared/assistant";
import { resolveCitations } from "../../../shared/assistant";
import { linkTarget, relativePath } from "../../../shared/vault-links";
import { CopperError } from "../errors";
import { createFile, readFile } from "../files/service";
import { openIndex } from "../index/db";
import type { JournalEntry } from "../journal/service";
import { parseFrontmatter } from "../markdown/frontmatter";
import { resolveInVault } from "../path";

const pad = (value: number) => String(value).padStart(2, "0");
export const dayKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const clock = (date: Date) =>
  `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const moment = (date: Date) => `${dayKey(date)} ${clock(date)}`;

type Schedule = Pick<
  AssistantRoutine,
  "cadence" | "time" | "weekday" | "created" | "lastPeriod" | "coveredTo"
>;

/**
 * The time from the end of the last recap to a scheduled run. Every entry
 * falls into one period, also after runs that failed or were missed.
 */
export interface RecapPeriod {
  /** Names the period: the day it ends, with the cadence. */
  key: string;
  label: string;
  /** Ends the file name, after "Daily recap" or "Weekly recap". */
  name: string;
  /** Start, inclusive, and end, exclusive. */
  from: Date;
  to: Date;
  /** Asked for before a run, which will cover the same entries again. */
  early?: boolean;
}

/** The routine's time on the day `days` after a date's. */
function onDay({ time }: Schedule, date: Date, days = 0): Date {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  // Building it from parts keeps the local time across a clock change.
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
    hour,
    minute,
  );
}

/** The latest scheduled run at or before `now`. */
function lastRun(schedule: Schedule, now: Date): Date {
  let run = onDay(schedule, now);
  if (run > now) run = onDay(schedule, run, -1);
  return schedule.cadence === "weekly"
    ? onDay(schedule, run, -((run.getDay() - schedule.weekday + 7) % 7))
    : run;
}

/** The latest period that is due by `now`, or null before the first one. */
export function duePeriod(
  routine: AssistantRoutine,
  now: Date,
): RecapPeriod | null {
  const run = lastRun(routine, now);
  return run < new Date(routine.created) ? null : periodEnding(routine, run);
}

/** Where a period ending at `to` starts, or null before the first recap. */
function coveredBefore(schedule: Schedule, to: Date): Date | null {
  const covered = new Date(schedule.coveredTo ?? Number.NaN);
  return covered < to ? covered : null;
}

/** The period that ends with the run on a day. */
export function periodEnding(schedule: Schedule, day: Date): RecapPeriod {
  const weekly = schedule.cadence === "weekly";
  const to = onDay(schedule, day);
  // The first recap covers a day or a week, or more if runs were missed.
  const usual = onDay(schedule, day, weekly ? -7 : -1);
  const created = new Date(schedule.created);
  const first = !schedule.lastPeriod && created < usual ? created : usual;
  const from = coveredBefore(schedule, to) ?? first;
  const name = dayKey(to);
  return {
    key: weekly ? `week-${name}` : name,
    label: `${moment(from)} to ${moment(to)}`,
    name,
    from,
    to,
  };
}

/** The period a saved key names, or null for anything else. */
export function periodFromKey(
  schedule: Schedule,
  key: string,
): RecapPeriod | null {
  const day = /^(?:week-)?(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!day) return null;
  const period = periodEnding(
    schedule,
    new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])),
  );
  return period.key === key ? period : null;
}

/** Everything since the last recap, with a name of its own. */
export function earlyPeriod(schedule: Schedule, now: Date): RecapPeriod {
  const from = coveredBefore(schedule, now) ?? lastRun(schedule, now);
  const name = `${dayKey(now)} at ${clock(now).replace(":", "")}`;
  return {
    key: `early-${schedule.cadence}-${name.replace(" at ", "-")}`,
    label: `${moment(from)} to ${moment(now)}`,
    name,
    from,
    to: new Date(now.getTime() + 1),
    early: true,
  };
}

export function entriesIn(
  entries: readonly JournalEntry[],
  period: RecapPeriod,
): JournalEntry[] {
  return entries
    .filter((entry) => {
      const created = new Date(entry.created);
      return created >= period.from && created < period.to;
    })
    .reverse();
}

export function entryTitle(entry: Pick<JournalEntry, "created">): string {
  return moment(new Date(entry.created));
}

export function entrySources(
  entries: readonly JournalEntry[],
): AssistantSource[] {
  return entries.map((entry) => ({
    title: entryTitle(entry),
    path: entry.path,
    text: entry.body,
  }));
}

/**
 * A free path for a recap. The routine's time tells it apart from another
 * routine's recap of the same day in the same folder.
 */
export function recapPath(
  root: string,
  routine: Pick<AssistantRoutine, "cadence" | "folder" | "time">,
  period: Pick<RecapPeriod, "name">,
): string {
  const kind = routine.cadence === "weekly" ? "Weekly" : "Daily";
  const plain = `${routine.folder}/${kind} recap ${period.name}`;
  const timed = `${plain} ${routine.time.replace(":", "")}`;
  for (let n = 0; ; n += 1) {
    const stem = n === 0 ? plain : n === 1 ? timed : `${timed} ${n}`;
    if (!fs.existsSync(resolveInVault(root, `${stem}.md`))) return `${stem}.md`;
  }
}

/** The indexed recap a routine wrote for a period, even if it was renamed. */
export function findRecap(
  root: string,
  dbPath: string,
  routineId: string,
  period: RecapPeriod,
): string | null {
  const db = openIndex(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT path FROM files
         WHERE json_extract(frontmatter_json, '$.type') = 'recap'
           AND json_extract(frontmatter_json, '$.period') = ?`,
      )
      .all(period.key) as { path: string }[];
    return (
      rows.find((row) => {
        try {
          const [source] = readFile(root, row.path);
          const { values } = parseFrontmatter(source);
          return values.period === period.key && values.routine === routineId;
        } catch {
          return false;
        }
      })?.path ?? null
    );
  } finally {
    db.close();
  }
}

export function recapNote(
  path: string,
  routineId: string,
  period: RecapPeriod,
  sources: readonly AssistantSource[],
  text: string,
  model: string,
): string {
  const links = sources.map(
    (source) =>
      `[${source.title}](${linkTarget(relativePath(path, source.path))})`,
  );
  return `---
type: recap
period: ${JSON.stringify(period.key)}
routine: ${JSON.stringify(routineId)}
generated: ${JSON.stringify(model)}
---

# Recap ${period.label}

*Written by AI from ${sources.length} Journal ${sources.length === 1 ? "entry" : "entries"}. Check it before relying on it.*

${resolveCitations(text, links)}
`;
}

/** Writes a recap, refusing to replace a file that appeared meanwhile. */
export function writeRecap(root: string, path: string, contents: string) {
  if (fs.existsSync(resolveInVault(root, path)))
    throw CopperError.invalid("A file with this recap’s name already exists");
  return createFile(root, path, contents);
}
