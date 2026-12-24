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

export interface RecapPeriod {
  /** Names the period: the day it ends, with the cadence. */
  key: string;
  label: string;
  /** Ends the file name, after "Daily recap" or "Weekly recap". */
  name: string;
  /** First and last local day, inclusive. */
  from: string;
  to: string;
}

/** The latest period that is due by `now`, or null before the first one. */
export function duePeriod(
  routine: AssistantRoutine,
  now: Date,
): RecapPeriod | null {
  const [hour = 0, minute = 0] = routine.time.split(":").map(Number);
  const due = new Date(now);
  due.setHours(hour, minute, 0, 0);
  if (due > now) due.setDate(due.getDate() - 1);
  if (routine.cadence === "weekly")
    due.setDate(due.getDate() - ((due.getDay() - routine.weekday + 7) % 7));
  // Shifting days across a clock change can move the time; set it again.
  due.setHours(hour, minute, 0, 0);
  if (due < new Date(routine.created)) return null;
  return periodEnding(routine.cadence, due);
}

export function periodEnding(
  cadence: AssistantRoutine["cadence"],
  end: Date,
): RecapPeriod {
  const to = dayKey(end);
  if (cadence === "daily")
    return { key: to, label: to, name: to, from: to, to };
  const start = new Date(end);
  start.setDate(start.getDate() - 6);
  const from = dayKey(start);
  return {
    key: `week-${to}`,
    label: `${from} to ${to}`,
    name: to,
    from,
    to,
  };
}

/** The period a saved key names, or null for anything else. */
export function periodFromKey(
  cadence: AssistantRoutine["cadence"],
  key: string,
): RecapPeriod | null {
  const day = /^(?:week-)?(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!day) return null;
  const period = periodEnding(
    cadence,
    new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])),
  );
  return period.key === key ? period : null;
}

/** A recap asked for before its period is over, with a name of its own. */
export function earlyPeriod(period: RecapPeriod, now: Date): RecapPeriod {
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return {
    ...period,
    key: `early-${period.key}-${time}`,
    label: `${period.label}, so far`,
    name: `${period.name} at ${time}`,
  };
}

export function entriesIn(
  entries: readonly JournalEntry[],
  period: RecapPeriod,
): JournalEntry[] {
  return entries
    .filter((entry) => {
      const day = dayKey(new Date(entry.created));
      return day >= period.from && day <= period.to;
    })
    .reverse();
}

export function entryTitle(entry: Pick<JournalEntry, "created">): string {
  const date = new Date(entry.created);
  return `${dayKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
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

export function recapPath(
  routine: Pick<AssistantRoutine, "cadence" | "folder">,
  period: Pick<RecapPeriod, "name">,
): string {
  const name =
    routine.cadence === "weekly"
      ? `Weekly recap ${period.name}`
      : `Daily recap ${period.name}`;
  return `${routine.folder}/${name}.md`;
}

/** The recap already written for a period, even if it was renamed. */
export function findRecap(
  root: string,
  dbPath: string,
  path: string,
  period: RecapPeriod,
): string | null {
  if (fs.existsSync(resolveInVault(root, path))) return path;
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
          return parseFrontmatter(source).values.period === period.key;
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
    throw CopperError.invalid("A recap for this period already exists");
  return createFile(root, path, contents);
}
