/** Notifications for events and for work that is due. */
import { Notification } from "electron";
import { type CalendarEvent, moveDay } from "../../shared/calendar";
import { localDay } from "../../shared/local-day";
import { calendarFolderOf } from "../../shared/preferences";
import {
  type DueWork,
  dueEvents,
  passed,
  type Reminder,
  workReminder,
} from "../../shared/reminders";
import { calendarEvents, calendarStamp } from "../native/calendar";
import { indexPathFor } from "../native/index/db";
import { listNoteTodos } from "../native/note-todos";
import { loadSettings } from "../native/settings";
import { listProjects } from "../native/tasks/project-service";
import { listIssues } from "../native/tasks/service";
import { DEFAULT_WORKFLOW } from "../native/tasks/workflow";
import { appState } from "./state";

const CHECK_MS = 30_000;
/** The longest reminder is a week before an event. */
const AHEAD_DAYS = 8;

function openWork(
  dbPath: string,
  { hiddenFolders, templatesFolder }: ReturnType<typeof loadSettings>,
): DueWork[] {
  const projects = new Map(listProjects(dbPath).map((item) => [item.id, item]));
  const issues = listIssues(dbPath).flatMap(
    ({ title, due, status, project }) => {
      const { category } =
        (projects.get(project ?? "")?.workflow ?? DEFAULT_WORKFLOW).find(
          ({ id }) => id === status,
        ) ?? {};
      return due && category !== "completed" && category !== "canceled"
        ? [{ title, due }]
        : [];
    },
  );
  const todos = listNoteTodos(dbPath, [
    ...hiddenFolders,
    templatesFolder,
  ]).flatMap(({ text, due, done }) =>
    due && !done ? [{ title: text, due }] : [],
  );
  return [...issues, ...todos];
}

let ahead: { key: string; events: CalendarEvent[] } | undefined;
/**
 * The events of yesterday and the next days. Working out a long series takes a while, so it
 * is done again only for another day or after a calendar changed.
 */
function eventsAhead(root: string, folder: string, today: string) {
  const key = [
    root,
    folder,
    today,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    calendarStamp(root, folder),
  ].join("\n");
  if (ahead?.key === key) return ahead.events;
  const { events, problems } = calendarEvents(
    root,
    folder,
    // A reminder from before midnight can still be due.
    moveDay(today, -1),
    moveDay(today, AHEAD_DAYS),
  );
  // A file that can't be read now can be back at the next check.
  ahead = problems.length ? undefined : { key, events };
  return events;
}

export function remindersBetween(
  root: string,
  dbPath: string,
  settings: ReturnType<typeof loadSettings>,
  since: number,
  now: number,
): Reminder[] {
  const today = localDay(new Date(now));
  const found: Reminder[] = [];
  if (settings.remindEvents)
    found.push(
      ...dueEvents(
        eventsAhead(root, calendarFolderOf(settings), today),
        since,
        now,
        settings.remindWorkAt || "09:00",
      ),
    );
  if (passed(settings.remindWorkAt, since, now)) {
    const work = workReminder(openWork(dbPath, settings), today);
    if (work) found.push(work);
  }
  return found;
}

export function installReminders(openToday: (root: string) => void): void {
  let since = Date.now();
  setInterval(() => {
    const now = Date.now();
    const settings = loadSettings(appState.configDir);
    if (!Notification.isSupported()) return;
    const vault = appState.vaults?.toRemind();
    if (vault)
      try {
        for (const { title, body } of remindersBetween(
          vault.path,
          indexPathFor(appState.dataDir, vault.id),
          settings,
          since,
          now,
        )) {
          const notice = new Notification({ title, body });
          notice.on("click", () => openToday(vault.path));
          notice.show();
        }
      } catch {
        // A Vault that is away now can remind again when it is back.
      }
    since = now;
  }, CHECK_MS).unref();
}
