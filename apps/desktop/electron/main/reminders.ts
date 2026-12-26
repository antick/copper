/** Notifications for events and for work that is due. */
import { Notification } from "electron";
import { moveDay } from "../../shared/calendar";
import { localDay } from "../../shared/local-day";
import {
  type DueWork,
  dueEvents,
  passed,
  type Reminder,
  workReminder,
} from "../../shared/reminders";
import { calendarEvents } from "../native/calendar";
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
        calendarEvents(
          root,
          settings.calendarFolder,
          today,
          moveDay(today, AHEAD_DAYS),
        ).events,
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
