import { copperInvoke } from "@/lib/copper/invoke";
import type { CalendarEvent, EventDraft } from "../../../shared/calendar";

export interface CalendarList {
  events: CalendarEvent[];
  files: string[];
  problems: string[];
  notes: { uid: string; path: string; title: string }[];
}

export const list = (vaultId: string, from: string, to: string) =>
  copperInvoke<CalendarList>("calendar_events", { vaultId, from, to });

export const create = (vaultId: string, event: EventDraft, file?: string) =>
  copperInvoke<{ file: string; uid: string }>("create_calendar_event", {
    vaultId,
    event,
    ...(file ? { file } : {}),
  });

const draftOf = ({
  title,
  start,
  end,
  repeat,
  place,
  notes,
  remind,
}: EventDraft): EventDraft => ({
  title,
  start,
  end,
  repeat,
  place,
  notes,
  remind,
});

export const update = (
  vaultId: string,
  { file, uid, occurrence, start }: CalendarEvent,
  event: EventDraft,
  only: boolean,
) =>
  copperInvoke<null>("update_calendar_event", {
    vaultId,
    before: { file, uid, occurrence, start },
    event: draftOf(event),
    only,
  });

export const remove = (
  vaultId: string,
  { file, uid, occurrence }: CalendarEvent,
  only: boolean,
) =>
  copperInvoke<null>("delete_calendar_event", {
    vaultId,
    path: file,
    uid,
    occurrence,
    only,
  });

export const importFile = (vaultId: string) =>
  copperInvoke<{ file: string; events: number } | null>("import_calendar", {
    vaultId,
  });

export const exportFile = (vaultId: string) =>
  copperInvoke<boolean>("export_calendars", { vaultId });
