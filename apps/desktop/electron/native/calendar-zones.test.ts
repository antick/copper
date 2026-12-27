import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addEvent,
  changeEvent,
  type EventDraft,
  eventsBetween,
  mergeCalendars,
} from "../../shared/calendar";
import {
  instantOf,
  readZones,
  wallIn,
  zoneLines,
  zoneNamed,
} from "../../shared/calendar-zones";

const OUTLOOK = `BEGIN:VTIMEZONE
TZID:W. Europe Standard Time
BEGIN:STANDARD
DTSTART:16010101T030000
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:16010101T020000
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3
END:DAYLIGHT
END:VTIMEZONE`;
const file = (zone: string, day: string, more = "", described = "") =>
  `BEGIN:VCALENDAR\n${described ? `${described}\n` : ""}BEGIN:VEVENT\nUID:a\nSUMMARY:Call\nDTSTART;TZID=${zone}:${day}T090000\nDTEND;TZID=${zone}:${day}T093000\n${more}END:VEVENT\nEND:VCALENDAR\n`;
const starts = (source: string, from: string, to: string) =>
  eventsBetween(source, "a.ics", from, to).map(({ start }) => start);

afterEach(() => vi.unstubAllEnvs());

describe("zones that a file describes", () => {
  it("uses them for names that only the writer knows", () => {
    vi.stubEnv("TZ", "America/New_York");
    const zone = "W. Europe Standard Time";
    // Between the two clock changes in March the distance is one hour less.
    const source = file(
      zone,
      "20260304",
      "RRULE:FREQ=WEEKLY;COUNT=5\n",
      OUTLOOK,
    );
    expect(starts(source, "2026-03-01", "2026-04-30")).toEqual([
      "2026-03-04T03:00",
      "2026-03-11T04:00",
      "2026-03-18T04:00",
      "2026-03-25T04:00",
      "2026-04-01T03:00",
    ]);
    expect(
      eventsBetween(source, "a.ics", "2026-03-01", "2026-03-05")[0],
    ).not.toHaveProperty("unknownZone");
  });

  it("agrees with the named zone all year", () => {
    const outlook = readZones(OUTLOOK.split("\n")).get(
      "W. Europe Standard Time",
    );
    if (!outlook) throw new Error("no zone");
    const berlin = zoneNamed("Europe/Berlin");
    for (let at = Date.UTC(2020, 0); at < Date.UTC(2031, 0); at += 5 * 36e5) {
      expect(wallIn(outlook, at)).toBe(wallIn(berlin, at));
      expect(instantOf(outlook, wallIn(berlin, at))).toBe(
        instantOf(berlin, wallIn(berlin, at)),
      );
    }
  });

  it("names a zone that nothing explains", () => {
    const [event] = eventsBetween(
      file("Moon Base Time", "20260304"),
      "a.ics",
      "2026-03-01",
      "2026-03-31",
    );
    expect(event).toMatchObject({
      start: "2026-03-04T09:00",
      unknownZone: "Moon Base Time",
    });
  });

  it("keeps the zone of a series that changes", () => {
    vi.stubEnv("TZ", "America/New_York");
    const source = file(
      "W. Europe Standard Time",
      "20260304",
      "RRULE:FREQ=WEEKLY;COUNT=5\n",
      OUTLOOK,
    );
    const [event] = eventsBetween(source, "a.ics", "2026-03-01", "2026-03-05");
    if (!event) throw new Error("no event");
    const next = changeEvent(
      source,
      event,
      { ...event, start: "2026-03-04T04:00", end: "2026-03-04T04:30" },
      false,
    );
    expect(next).toContain(
      "DTSTART;TZID=W. Europe Standard Time:20260304T100000",
    );
    expect(next.match(/BEGIN:VTIMEZONE/g)).toHaveLength(1);
  });
});

describe("series whose time stays", () => {
  const change = (source: string, next: Partial<EventDraft>) => {
    const [event] = eventsBetween(source, "a.ics", "2027-01-01", "2027-12-31");
    if (!event) throw new Error("no event");
    return changeEvent(source, event, { ...event, ...next }, false);
  };
  const all = (source: string) => starts(source, "2027-01-01", "2027-12-31");
  const utc = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:a
SUMMARY:Call
DTSTART:20270315T150000Z
DTEND:20270315T160000Z
RRULE:FREQ=WEEKLY;COUNT=4
EXDATE:20270322T150000Z
END:VEVENT
END:VCALENDAR
`;

  it("keeps UTC until the user sets another time", () => {
    vi.stubEnv("TZ", "Europe/Berlin");
    const before = ["2027-03-15T16:00", "2027-03-29T17:00", "2027-04-05T17:00"];
    expect(all(utc)).toEqual(before);
    expect(all(change(utc, { title: "Talk", remind: 5 }))).toEqual(before);
    expect(all(change(utc, { end: "2027-03-15T18:00" }))).toEqual(before);
    expect(
      all(change(utc, { start: "2027-03-15T18:00", end: "2027-03-15T19:00" })),
    ).toEqual(["2027-03-15T18:00", "2027-03-29T18:00", "2027-04-05T18:00"]);
  });

  it("leaves the times in the file as they are written", () => {
    const odd = file("Nobody Knows", "20270315", "RRULE:FREQ=WEEKLY;COUNT=2\n");
    expect(change(odd, { title: "Talk" })).toContain(
      "DTSTART;TZID=Nobody Knows:20270315T090000",
    );
  });

  it("uses the own zone for a single event that starts to repeat", () => {
    vi.stubEnv("TZ", "Europe/Berlin");
    const once = utc.replace(/RRULE.*\n|EXDATE.*\n/g, "");
    expect(all(change(once, { repeat: "FREQ=WEEKLY;COUNT=3" }))).toEqual([
      "2027-03-15T16:00",
      "2027-03-22T16:00",
      "2027-03-29T16:00",
    ]);
  });
});

describe("zones that Copper writes", () => {
  it.each([
    "America/New_York",
    "Europe/Berlin",
    "Europe/Dublin",
    "Australia/Sydney",
    "America/Santiago",
    "America/Sao_Paulo",
    "Africa/Casablanca",
    "Asia/Kolkata",
    "Asia/Kathmandu",
    "Europe/Istanbul",
  ])("describes %s for apps that don’t know the name", (name) => {
    const lines = zoneLines(name, 2015, 2031).map((line) =>
      line.replace(`TZID:${name}`, "TZID:Mine"),
    );
    const mine = readZones(lines).get("Mine");
    if (!mine) throw new Error("no zone");
    const real = zoneNamed(name);
    for (let at = Date.UTC(2015, 0); at < Date.UTC(2031, 0); at += 5 * 36e5)
      if (wallIn(mine, at) !== wallIn(real, at))
        throw new Error(`${name} differs at ${new Date(at).toISOString()}`);
  });

  it("writes a rule that goes on for steady zones", () => {
    const text = zoneLines("America/New_York", 2026, 2031).join("\n");
    expect(text).toContain("RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU");
    expect(text).toContain("RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU");
    expect(zoneLines("Europe/Berlin", 2026, 2031).join("\n")).toContain(
      "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
    );
  });

  it("puts it before the events, once", () => {
    vi.stubEnv("TZ", "America/New_York");
    const draft: EventDraft = {
      title: "Standup",
      start: "2026-03-02T09:00",
      end: "2026-03-02T09:15",
      repeat: "FREQ=WEEKLY",
      place: "",
      notes: "",
      remind: null,
    };
    const once = addEvent("", "a", draft);
    const twice = addEvent(once, "b", draft);
    expect(once).toContain("DTSTART;TZID=America/New_York:20260302T090000");
    expect(twice.match(/BEGIN:VTIMEZONE/g)).toHaveLength(1);
    expect(twice.indexOf("END:VTIMEZONE")).toBeLessThan(
      twice.indexOf("BEGIN:VEVENT"),
    );
    // An event without a zone needs none.
    expect(addEvent("", "a", { ...draft, repeat: null })).not.toContain(
      "VTIMEZONE",
    );
  });

  it("adds one that an imported file left out", () => {
    const merged = mergeCalendars("", [file("Europe/Berlin", "20260304")]);
    expect(merged).toContain("BEGIN:VTIMEZONE\r\nTZID:Europe/Berlin");
    // The merged file keeps the description from an imported one.
    const outlook = mergeCalendars("", [
      file("W. Europe Standard Time", "20260304", "", OUTLOOK),
    ]);
    expect(outlook.match(/BEGIN:VTIMEZONE/g)).toHaveLength(1);
  });

  it("keeps zones apart that share a name of their own", () => {
    vi.stubEnv("TZ", "UTC");
    const zone = (more = "") =>
      OUTLOOK.replace("W. Europe Standard Time", "Custom").replace(
        "BEGIN:STANDARD",
        `${more}BEGIN:STANDARD`,
      );
    const america = zone()
      .replaceAll("+0100", "-0500")
      .replaceAll("+0200", "-0400");
    const one = file("Custom", "20260106", "", america);
    const other = file(
      "Custom",
      "20260107",
      "EXDATE;TZID=Custom:20260114T090000\nRRULE:FREQ=WEEKLY;COUNT=3\nDESCRIPTION:in ;TZID=Custom: too\n",
      zone(),
    ).replace("UID:a", "UID:b");
    const merged = mergeCalendars("", [one, other]);
    expect(starts(merged, "2026-01-01", "2026-01-31")).toEqual([
      "2026-01-06T14:00",
      "2026-01-07T08:00",
      "2026-01-21T08:00",
    ]);
    expect(merged).toContain("DESCRIPTION:in ;TZID=Custom: too");
    // Importing again, with a note of the program in the zone, adds nothing.
    const again = mergeCalendars(merged, [
      other.replace(zone(), zone("X-MADE-BY:me\n")),
    ]);
    expect(again.match(/BEGIN:VTIMEZONE/g)).toHaveLength(2);
    expect(starts(again, "2026-01-01", "2026-01-31")).toHaveLength(3);
  });
});
