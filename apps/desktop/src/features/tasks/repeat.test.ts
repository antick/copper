import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  firstRepeat,
  nextRepeat,
  parseRepeat,
  repeatText,
} from "../../../shared/repeat";

const next = (text: string, date: string | null, today: string) => {
  const rule = parseRepeat(text);
  if (!rule) throw new Error(`Unknown: ${text}`);
  const result = nextRepeat(rule, date, today);
  return [result.day, repeatText(result.rule)];
};

describe("repeat words", () => {
  it.each([
    ["every day", "every day"],
    ["Every 2 weeks", "every 2 weeks"],
    ["every other week", "every 2 weeks"],
    ["every weekday when done", "every weekday when done"],
    ["every friday", "every week on friday"],
    ["every week on thu, mon", "every week on monday, thursday"],
    ["every month on the last day", "every month on the last day"],
    ["every 3 months on the 2nd", "every 3 months on the 2nd"],
    ["every month on the 11th", "every month on the 11th"],
    ["every year", "every year"],
  ])("reads %s", (text, written) => {
    const rule = parseRepeat(text);
    expect(rule && repeatText(rule)).toBe(written);
    expect(parseRepeat(written)).toEqual(rule);
  });

  it.each([
    "",
    "weekly",
    "every",
    "every 0 days",
    "every month on the 32nd",
    "every week on someday",
    "every day on monday",
    "every full moon",
  ])("does not guess at %j", (text) => expect(parseRepeat(text)).toBeNull());

  it("ignores values that are not text", () =>
    expect(parseRepeat(7)).toBeNull());
});

describe("next day", () => {
  it("keeps the last day of a month", () =>
    expect(
      next("every month on the last day", "2026-12-31", "2026-12-28"),
    ).toEqual(["2027-01-31", "every month on the last day"]));

  it("does not drift after a short month", () => {
    const [day, rule] = next("every month", "2027-01-31", "2027-01-31");
    expect([day, rule]).toEqual(["2027-02-28", "every month on the 31st"]);
    expect(next(rule, day, day)[0]).toBe("2027-03-31");
  });

  it("uses the days of the week, then skips weeks", () => {
    const rule = "every 2 weeks on monday, thursday";
    expect(next(rule, "2026-12-28", "2026-12-28")[0]).toBe("2026-12-31");
    expect(next(rule, "2026-12-31", "2026-12-31")[0]).toBe("2027-01-11");
    // Sunday ends its week.
    expect(next("every 2 weeks on sunday", "2027-01-03", "2027-01-03")[0]).toBe(
      "2027-01-17",
    );
  });

  it("leaves out days that have passed", () => {
    expect(next("every week", "2026-12-01", "2026-12-28")[0]).toBe(
      "2026-12-29",
    );
    expect(next("every day", "2026-12-01", "2026-12-28")[0]).toBe("2026-12-28");
  });

  it("counts from the day it is done", () =>
    expect(next("every 10 days when done", "2026-12-01", "2026-12-28")[0]).toBe(
      "2027-01-07",
    ));

  it("does not tie work when done to the end of a month", () => {
    const [day, rule] = next(
      "every month when done",
      "2026-01-10",
      "2026-01-30",
    );
    expect(day).toBe("2026-02-28");
    expect(next(rule, day, "2026-03-05")[0]).toBe("2026-04-05");
  });

  it("keeps a leap day when it can", () =>
    expect(next("every year", "2028-02-29", "2028-02-29")[0]).toBe(
      "2029-02-28",
    ));

  it("finds the first day a rule names", () => {
    const first = (text: string) => {
      const rule = parseRepeat(text);
      return rule && firstRepeat(rule, "2026-12-28");
    };
    expect(first("every monday")).toBe("2026-12-28");
    expect(first("every month on the 1st")).toBe("2027-01-01");
    expect(first("every 2 weeks")).toBeNull();
  });

  it("counts days over a clock change", () => {
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
  });
});
