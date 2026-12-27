import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EventDraft } from "../../shared/calendar";
import { dueEvents, passed, workReminder } from "../../shared/reminders";
import {
  calendarEvents,
  createEvent,
  deleteEvent,
  eventNotes,
  exportCalendars,
  importCalendar,
  updateEvent,
} from "./calendar";
import { indexVault } from "./index/indexer";

let root = "";
const draft: EventDraft = {
  title: "Dentist",
  start: "2026-12-28T15:00",
  end: "2026-12-28T15:30",
  repeat: null,
  place: "",
  notes: "",
  remind: 10,
};
const list = () =>
  calendarEvents(root, "Calendar", "2026-12-01", "2027-01-31").events;

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "copper-cal-")));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("calendars of a Vault", () => {
  it("adds, changes and deletes an event in a plain file", () => {
    expect(list()).toEqual([]);
    const { file } = createEvent(root, "Calendar", draft);
    expect(file).toBe("Calendar/Events.ics");
    const [event] = list();
    if (!event) throw new Error("no event");
    updateEvent(root, "Calendar", event, { ...draft, title: "Doctor" }, false);
    expect(list()).toMatchObject([{ title: "Doctor", remind: 10 }]);
    deleteEvent(root, "Calendar", event, false);
    expect(list()).toEqual([]);
  });

  it("refuses other files and wrong events", () => {
    fs.writeFileSync(path.join(root, "Plan.md"), "# Plan\n");
    createEvent(root, "Calendar", draft);
    const [event] = list();
    if (!event) throw new Error("no event");
    for (const file of ["Plan.md", "../out.ics", "Calendar/None.ics"])
      expect(() =>
        updateEvent(root, "Calendar", { ...event, file }, draft, false),
      ).toThrow();
    expect(() =>
      createEvent(root, "Calendar", { ...draft, end: "2026-12-27T15:00" }),
    ).toThrow("The end is before the start");
    expect(() =>
      createEvent(root, "Calendar", {
        ...draft,
        repeat: "FREQ=DAILY\r\nATTACH:x",
      }),
    ).toThrow("Invalid repeat");
  });

  it("names a file that it can't read and shows the others", () => {
    createEvent(root, "Calendar", draft);
    fs.writeFileSync(path.join(root, "Calendar", "Broken.ics"), "hello");
    const { events, problems } = calendarEvents(
      root,
      "Calendar",
      "2026-12-01",
      "2027-01-31",
    );
    expect(events).toHaveLength(1);
    expect(problems).toEqual(["Calendar/Broken.ics"]);
  });

  it("imports a calendar twice without doubles and exports all of them", () => {
    const source = path.join(root, "work.ics");
    fs.writeFileSync(
      source,
      "BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:x\nSUMMARY:Review\nDTSTART;VALUE=DATE:20261229\nEND:VEVENT\nEND:VCALENDAR\n",
    );
    createEvent(root, "Calendar", draft);
    expect(importCalendar(root, "Calendar", source)).toEqual({
      file: "Calendar/work.ics",
      events: 1,
    });
    importCalendar(root, "Calendar", source);
    expect(list().map(({ title }) => title)).toEqual(["Dentist", "Review"]);
    const all = exportCalendars(root, "Calendar");
    expect(all.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(all.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
  });

  it("shows and keeps events that have no id", () => {
    const event = (title: string, more = "") =>
      `BEGIN:VEVENT\nDTSTAMP:20260101T000000Z\nSUMMARY:${title}\nDTSTART;VALUE=DATE:20261229\n${more}END:VEVENT\n`;
    const calendar = (...events: string[]) =>
      `BEGIN:VCALENDAR\nVERSION:2.0\n${events.join("")}END:VCALENDAR\n`;
    const put = (name: string, text: string) => {
      const file = path.join(root, name);
      fs.writeFileSync(file, text);
      return file;
    };
    const titles = () => list().map(({ title }) => title);
    const alarm =
      "BEGIN:VALARM\nUID:alarm\nACTION:DISPLAY\nTRIGGER:-PT5M\nEND:VALARM\n";
    const club = put(
      "club.ics",
      calendar(
        event("One", "UID:\n"),
        event("Two", alarm),
        event("Two", alarm),
      ),
    );
    expect(importCalendar(root, "Calendar", club).events).toBe(3);
    expect(titles()).toEqual(["One", "Two", "Two"]);
    const ids = list().map(({ uid }) => uid);
    expect(new Set(ids).size).toBe(3);
    expect(list().map(({ uid }) => uid)).toEqual(ids);

    // Only the time of writing is another one, so these are the same events.
    put(
      "club.ics",
      fs.readFileSync(club, "utf8").replaceAll("20260101T", "20270101T"),
    );
    importCalendar(root, "Calendar", club);
    expect(list().map(({ uid }) => uid)).toEqual(ids);

    const work = put("work.ics", calendar(event("Three")));
    importCalendar(root, "Calendar", work);
    const all = exportCalendars(root, "Calendar");
    expect(all.match(/SUMMARY:\w+/g)?.sort()).toEqual([
      "SUMMARY:One",
      "SUMMARY:Three",
      "SUMMARY:Two",
      "SUMMARY:Two",
    ]);

    const [one] = list();
    if (!one) throw new Error("no event");
    updateEvent(root, "Calendar", one, { ...one, title: "Uno" }, false);
    expect(list().find(({ title }) => title === "Uno")?.uid).toBe(one.uid);
    deleteEvent(root, "Calendar", one, false);
    expect(titles().sort()).toEqual(["Three", "Two", "Two"]);
  });

  it("finds the note of an event by its property", () => {
    fs.writeFileSync(
      path.join(root, "Moved.md"),
      '---\nevent: "abc"\n---\n\n# Dentist\n',
    );
    const db = path.join(root, "index.db");
    indexVault(db, root);
    expect(eventNotes(db)).toEqual([
      { uid: "abc", path: "Moved.md", title: "Dentist" },
    ]);
  });
});

describe("reminders", () => {
  const at = (time: string) => new Date(time).getTime();
  const event = {
    ...draft,
    file: "Calendar/Events.ics",
    uid: "a",
    occurrence: null,
  };
  it("reminds once, at the chosen time before an event", () => {
    const due = (since: string, now: string) =>
      dueEvents([event], at(since), at(now), "09:00").map(({ title }) => title);
    expect(due("2026-12-28T14:49:00", "2026-12-28T14:49:30")).toEqual([]);
    expect(due("2026-12-28T14:49:45", "2026-12-28T14:50:15")).toEqual([
      "Dentist",
    ]);
    expect(due("2026-12-28T14:50:15", "2026-12-28T14:50:45")).toEqual([]);
    // After a short sleep it is late, and after a long one it is not useful.
    expect(due("2026-12-28T14:00:00", "2026-12-28T15:20:00")).toHaveLength(1);
    expect(due("2026-12-28T14:00:00", "2026-12-28T20:00:00")).toEqual([]);
  });

  it("puts due work in one message", () => {
    const work = ["2026-12-28", "2026-12-20", "2027-01-02"].map((due, n) => ({
      title: `Work ${n}`,
      due,
    }));
    expect(workReminder(work, "2026-12-28")).toEqual({
      title: "1 due today, 1 overdue",
      body: "Work 0, Work 1",
    });
    expect(workReminder([], "2026-12-28")).toBeNull();
    expect(
      passed("09:00", at("2026-12-28T08:59:50"), at("2026-12-28T09:00:20")),
    ).toBe(true);
    expect(
      passed("09:00", at("2026-12-28T09:00:20"), at("2026-12-28T09:00:50")),
    ).toBe(false);
    expect(
      passed("23:45", at("2026-12-28T23:40:00"), at("2026-12-29T00:10:00")),
    ).toBe(true);
    expect(
      passed("23:45", at("2026-12-28T23:50:00"), at("2026-12-29T00:10:00")),
    ).toBe(false);
    expect(
      passed("", at("2026-12-28T08:59:50"), at("2026-12-28T09:00:20")),
    ).toBe(false);
  });
});
