import { describe, expect, it } from "vitest";
import {
  addEvent,
  changeEvent,
  countEvents,
  type EventDraft,
  eventsBetween,
  isCalendarText,
  joinRepeat,
  mergeCalendars,
  moveDay,
  moveTime,
  removeEvent,
  repeatLabel,
} from "../../shared/calendar";

const draft = (change: Partial<EventDraft> = {}): EventDraft => ({
  title: "Dentist",
  start: "2026-12-28T15:00",
  end: "2026-12-28T15:30",
  repeat: null,
  place: "",
  notes: "",
  remind: null,
  ...change,
});
const list = (source: string, from = "2026-12-01", to = "2027-01-31") =>
  eventsBetween(source, "Calendar/Events.ics", from, to).map(
    ({ title, start, end }) => `${title} ${start} ${end}`,
  );
const all = (source: string, from = "2026-12-01", to = "2027-01-31") =>
  eventsBetween(source, "Calendar/Events.ics", from, to);

describe("calendar files", () => {
  it("writes an event and reads it back", () => {
    const source = addEvent(
      "",
      "a",
      draft({
        title: "Lunch; with a, b",
        place: "Café",
        notes: "Line 1\nLine 2",
        remind: 10,
      }),
    );
    expect(isCalendarText(source)).toBe(true);
    expect(all(source)).toMatchObject([
      {
        title: "Lunch; with a, b",
        start: "2026-12-28T15:00",
        end: "2026-12-28T15:30",
        place: "Café",
        notes: "Line 1\nLine 2",
        remind: 10,
        repeat: null,
      },
    ]);
  });

  it("reads whole days with the last day included", () => {
    const source = addEvent(
      "",
      "a",
      draft({ title: "Trip", start: "2026-12-30", end: "2027-01-02" }),
    );
    expect(source).toContain("DTEND;VALUE=DATE:20270103");
    expect(list(source, "2027-01-02", "2027-01-02")).toEqual([
      "Trip 2026-12-30 2027-01-02",
    ]);
    expect(list(source, "2027-01-03", "2027-01-05")).toEqual([]);
  });

  it("keeps lines that it does not know, and folds long ones", () => {
    const long = "é".repeat(120);
    const source = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:Work\r\nBEGIN:VEVENT\r\nUID:a\r\nX-TEAM;X-P="a:b;c":blue\r\nATTENDEE;CN="Lee, Sam":mailto:sam@example.com\r\nSUMMARY:Old\r\nDTSTART:20261228T100000Z\r\nDTEND:20261228T110000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
    const [event] = all(source);
    if (!event) throw new Error("no event");
    const next = changeEvent(source, event, { ...event, title: long }, false);
    expect(next).toContain('X-TEAM;X-P="a:b;c":blue');
    expect(next).toContain('ATTENDEE;CN="Lee, Sam":mailto:sam@example.com');
    expect(next).toContain("X-WR-CALNAME:Work");
    expect(
      next.split("\r\n").every((line) => Buffer.byteLength(line) <= 75),
    ).toBe(true);
    expect(all(next)[0]?.title).toBe(long);
    expect(all(next)[0]?.start).toBe(event.start);
  });

  it("repeats at the same local time through a clock change", () => {
    const source = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:a\nSUMMARY:Call\nDTSTART;TZID=Europe/Berlin:20260325T090000\nDTEND;TZID=Europe/Berlin:20260325T093000\nRRULE:FREQ=WEEKLY;COUNT=2\nEND:VEVENT\nEND:VCALENDAR`;
    const [before, after] = all(source, "2026-03-20", "2026-04-10");
    // Berlin is at UTC+1 before March 29 and at UTC+2 after it.
    expect(new Date(before?.start ?? "").toISOString()).toBe(
      "2026-03-25T08:00:00.000Z",
    );
    expect(new Date(after?.start ?? "").toISOString()).toBe(
      "2026-04-01T07:00:00.000Z",
    );
  });

  it("leaves out skipped days and shows moved ones once", () => {
    let source = addEvent("", "a", draft({ repeat: "FREQ=DAILY;COUNT=4" }));
    const [, second, third] = all(source);
    if (!second || !third) throw new Error("no events");
    source = removeEvent(source, second, true);
    source = changeEvent(
      source,
      third,
      { ...third, start: "2026-12-30T18:00", end: "2026-12-30T18:30" },
      true,
    );
    expect(list(source)).toEqual([
      "Dentist 2026-12-28T15:00 2026-12-28T15:30",
      "Dentist 2026-12-31T15:00 2026-12-31T15:30",
      "Dentist 2026-12-30T18:00 2026-12-30T18:30",
    ]);
    // The moved one can move again and can go away.
    const moved = all(source).find(({ start }) => start.endsWith("18:00"));
    if (!moved) throw new Error("no moved event");
    const again = changeEvent(
      source,
      moved,
      { ...moved, start: "2026-12-30T20:00", end: "2026-12-30T20:30" },
      true,
    );
    expect(list(again)).toHaveLength(3);
    expect(list(again)).toContain("Dentist 2026-12-30T20:00 2026-12-30T20:30");
    expect(list(removeEvent(again, moved, true))).toHaveLength(2);
  });

  it("moves a whole series from any of its events", () => {
    let source = addEvent(
      "",
      "a",
      draft({ repeat: "FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4" }),
    );
    const third = all(source)[2];
    if (!third) throw new Error("no event");
    source = removeEvent(source, third, true);
    const second = all(source)[1];
    expect(second?.start).toBe("2026-12-30T15:00");
    if (!second) throw new Error("no event");
    const next = changeEvent(
      source,
      second,
      { ...second, start: "2026-12-31T16:00", end: "2026-12-31T17:00" },
      false,
    );
    expect(list(next)).toEqual([
      "Dentist 2026-12-29T16:00 2026-12-29T17:00",
      "Dentist 2026-12-31T16:00 2026-12-31T17:00",
      "Dentist 2027-01-07T16:00 2027-01-07T17:00",
    ]);
  });

  it("keeps every event of a series with a last day when it moves", () => {
    const starts = (source: string) =>
      all(source, "2026-12-01", "2027-12-31").map(({ start }) => start);
    const move = (source: string, start: string, from = 0) => {
      const event = all(source, "2026-12-01", "2027-12-31")[from];
      if (!event) throw new Error("no event");
      const end = moveTime(start, start.length > 10 ? 30 : 0);
      return changeEvent(source, event, { ...event, start, end }, false);
    };
    const daily = addEvent(
      "",
      "a",
      draft({ repeat: joinRepeat("FREQ=DAILY", "2026-12-30", false) }),
    );
    expect(starts(daily)).toHaveLength(3);
    const later = move(daily, "2027-01-20T18:00");
    expect(starts(later)).toEqual([
      "2027-01-20T18:00",
      "2027-01-21T18:00",
      "2027-01-22T18:00",
    ]);
    // Again, from another event, over a clock change, and back.
    const summer = move(later, "2027-07-21T18:30", 1);
    expect(starts(summer)).toHaveLength(3);
    expect(starts(move(summer, "2026-12-28T15:00"))).toEqual(starts(daily));
    // As whole days, and with months of different lengths.
    expect(starts(move(daily, "2027-01-01"))).toEqual([
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
    const monthly = addEvent(
      "",
      "a",
      draft({
        start: "2027-02-15",
        end: "2027-02-15",
        repeat: "FREQ=MONTHLY;UNTIL=20270415",
      }),
    );
    expect(starts(move(monthly, "2027-03-15"))).toEqual([
      "2027-03-15",
      "2027-04-15",
      "2027-05-15",
    ]);
  });

  it("follows a last day that changes, and refuses one before the start", () => {
    const weekly = addEvent(
      "",
      "a",
      draft({
        repeat: joinRepeat("FREQ=WEEKLY;BYDAY=MO", "2027-01-11", false),
      }),
    );
    const [event] = all(weekly);
    if (!event) throw new Error("no event");
    const next = {
      ...event,
      start: "2026-12-29T15:00",
      end: "2026-12-29T15:30",
      repeat: joinRepeat("FREQ=WEEKLY;BYDAY=MO", "2027-01-05", false),
    };
    expect(all(changeEvent(weekly, event, next, false))).toMatchObject([
      { start: "2026-12-29T15:00" },
      { start: "2027-01-05T15:00" },
    ]);
    const early = joinRepeat("FREQ=WEEKLY", "2026-12-20", false);
    const message = "The last day is before the first event";
    expect(() => addEvent("", "a", draft({ repeat: early }))).toThrow(message);
    expect(() =>
      changeEvent(weekly, event, { ...event, repeat: early }, false),
    ).toThrow(message);
  });

  it("shows dates that stand beside a rule or alone, and moves them", () => {
    const file = (...lines: string[]) =>
      [
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "UID:a",
        "SUMMARY:Dentist",
        "DTSTART:20261228T150000",
        "DTEND:20261228T153000",
        ...lines,
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n");
    const starts = (source: string) =>
      all(source)
        .map(({ start }) => start)
        .sort();
    const alone = file(
      "RDATE:20261230T150000,20270104T150000",
      "RDATE;VALUE=PERIOD:20270106T150000/PT1H",
    );
    expect(starts(alone)).toEqual([
      "2026-12-28T15:00",
      "2026-12-30T15:00",
      "2027-01-04T15:00",
      "2027-01-06T15:00",
    ]);
    const second = all(alone)[1];
    if (!second) throw new Error("no event");
    const time = { start: "2026-12-31T09:00", end: "2026-12-31T09:30" };
    expect(
      starts(changeEvent(alone, second, { ...second, ...time }, false)),
    ).toEqual([
      "2026-12-29T09:00",
      "2026-12-31T09:00",
      "2027-01-05T09:00",
      "2027-01-07T09:00",
    ]);
    expect(
      starts(changeEvent(alone, second, { ...second, ...time }, true)),
    ).toEqual([
      "2026-12-28T15:00",
      "2026-12-31T09:00",
      "2027-01-04T15:00",
      "2027-01-06T15:00",
    ]);
    expect(starts(removeEvent(alone, second, true))).toHaveLength(3);

    // The rule has the first extra date too, which shows once.
    const both = file(
      "RRULE:FREQ=WEEKLY;COUNT=2",
      "RDATE:20270104T150000,20270106T150000",
    );
    const [event] = all(both);
    if (!event) throw new Error("no event");
    expect(starts(both)).toHaveLength(3);
    const moved = { start: "2026-12-28T16:00", end: "2026-12-28T16:30" };
    expect(
      starts(changeEvent(both, event, { ...event, ...moved }, false)),
    ).toEqual(["2026-12-28T16:00", "2027-01-04T16:00", "2027-01-06T16:00"]);
    expect(
      starts(changeEvent(both, event, { ...event, repeat: null }, false)),
    ).toEqual(["2026-12-28T15:00"]);
  });

  it("stops a series and removes all of it", () => {
    const source = addEvent("", "a", draft({ repeat: "FREQ=DAILY;COUNT=4" }));
    const event = all(source)[0];
    if (!event) throw new Error("no event");
    const once = changeEvent(source, event, { ...event, repeat: null }, false);
    expect(list(once)).toHaveLength(1);
    expect(countEvents(removeEvent(source, event, false))).toBe(0);
  });

  it("does not hang on a rule for each second", () => {
    const source = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:a\nSUMMARY:Odd\nDTSTART:19700101T000000Z\nRRULE:FREQ=SECONDLY\nEND:VEVENT\nEND:VCALENDAR`;
    const start = performance.now();
    list(source);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it("merges files and replaces the same event", () => {
    const one = addEvent("", "a", draft());
    const two = addEvent(
      addEvent("", "a", draft({ title: "Doctor" })),
      "b",
      draft({ title: "Lunch" }),
    );
    expect(list(mergeCalendars(one, [two]))).toEqual([
      "Doctor 2026-12-28T15:00 2026-12-28T15:30",
      "Lunch 2026-12-28T15:00 2026-12-28T15:30",
    ]);
  });

  it("moves days and times and names a rule", () => {
    expect(moveDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(moveTime("2026-12-31T23:30", 45)).toBe("2027-01-01T00:15");
    expect(repeatLabel("FREQ=WEEKLY;INTERVAL=2")).toBe("Every 2 weeks");
  });
});
