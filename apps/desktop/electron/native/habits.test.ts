import { describe, expect, it } from "vitest";
import {
  addHabit,
  checkHabit,
  type Habit,
  type HabitRule,
  habitStatus,
  isDutyOn,
  NO_HABITS,
  orderHabits,
  parseHabits,
  removeHabit,
  ruleLabel,
  streakOf,
  updateHabit,
} from "../../shared/habits";

const habit = (rule: HabitRule, ...done: string[]): Habit => ({
  id: "h",
  name: "Walk",
  rule,
  done,
});
const daily: HabitRule = { kind: "daily" };
const monThu: HabitRule = { kind: "weekdays", days: [1, 4] };
// 2026-12-28 is a Monday.

describe("streaks", () => {
  it("counts days in a row and gives today time", () => {
    const walk = habit(daily, "2026-12-25", "2026-12-26", "2026-12-27");
    expect(streakOf(walk, "2026-12-28")).toBe(3);
    expect(
      streakOf({ ...walk, done: [...walk.done, "2026-12-28"] }, "2026-12-28"),
    ).toBe(4);
    expect(streakOf(walk, "2026-12-29")).toBe(0);
    expect(streakOf(habit(daily), "2026-12-28")).toBe(0);
  });

  it("goes over a year end, a leap day and a clock change", () => {
    expect(
      streakOf(habit(daily, "2026-12-31", "2027-01-01"), "2027-01-02"),
    ).toBe(2);
    expect(
      streakOf(
        habit(daily, "2028-02-28", "2028-02-29", "2028-03-01"),
        "2028-03-01",
      ),
    ).toBe(3);
    expect(
      streakOf(
        habit(daily, "2027-03-27", "2027-03-28", "2027-03-29"),
        "2027-03-29",
      ),
    ).toBe(3);
  });

  it("does not end on a day without a duty", () => {
    const run = habit(monThu, "2026-12-21", "2026-12-24", "2026-12-28");
    // Tuesday and Wednesday are off.
    expect(streakOf(run, "2026-12-30")).toBe(3);
    // Thursday is due, but not over.
    expect(streakOf(run, "2026-12-31")).toBe(3);
    expect(streakOf(run, "2027-01-01")).toBe(0);
    expect(isDutyOn(run, "2026-12-29")).toBe(false);
    expect(habitStatus(run, "2026-12-29")).toBe("3 day streak · off today");
  });

  it("counts whole weeks for a number of times in a week", () => {
    const read = habit(
      { kind: "weekly", times: 2 },
      "2026-12-14",
      "2026-12-16",
      "2026-12-20",
      "2026-12-26",
      "2026-12-28",
    );
    expect(streakOf(read, "2026-12-29")).toBe(2);
    expect(habitStatus(read, "2026-12-29")).toBe(
      "1 of 2 this week · 2 week streak",
    );
    const more = { ...read, done: [...read.done, "2026-12-30"] };
    expect(streakOf(more, "2026-12-30")).toBe(3);
    expect(isDutyOn(more, "2026-12-31")).toBe(false);
    // The week before had only one, and the week after ends the streak.
    expect(streakOf(read, "2027-01-04")).toBe(0);
  });

  it("gives a habit for every few days until its day is over", () => {
    const plants = habit(
      { kind: "every", days: 3 },
      "2026-12-20",
      "2026-12-24",
      "2026-12-27",
    );
    // Four days between the first two is too long.
    expect(streakOf(plants, "2026-12-28")).toBe(2);
    expect(isDutyOn(plants, "2026-12-29")).toBe(false);
    expect(isDutyOn(plants, "2026-12-30")).toBe(true);
    expect(streakOf(plants, "2026-12-30")).toBe(2);
    expect(streakOf(plants, "2026-12-31")).toBe(0);
    expect(habitStatus(plants, "2026-12-30")).toBe("Every 3 days · 2 in a row");
  });

  it("leaves out days that are still to come", () => {
    expect(streakOf(habit(daily, "2026-12-30"), "2026-12-28")).toBe(0);
  });
});

describe("changes", () => {
  const data = addHabit(
    addHabit(NO_HABITS, "a", "Walk", daily),
    "b",
    "Read",
    monThu,
  );

  it("marks a day once, in order, and takes it back", () => {
    let next = checkHabit(data, "a", "2026-12-28", true);
    next = checkHabit(next, "a", "2026-12-25", true);
    next = checkHabit(next, "a", "2026-12-28", true);
    expect(next.habits[0]?.done).toEqual(["2026-12-25", "2026-12-28"]);
    next = checkHabit(next, "a", "2026-12-28", false);
    expect(next.habits[0]?.done).toEqual(["2026-12-25"]);
  });

  it("keeps the days of an archived or changed habit", () => {
    const marked = checkHabit(data, "a", "2026-12-28", true);
    const next = updateHabit(marked, "a", { archived: true, rule: monThu });
    expect(next.habits[0]).toMatchObject({
      archived: true,
      rule: monThu,
      done: ["2026-12-28"],
    });
    expect(removeHabit(next, "a").habits.map(({ id }) => id)).toEqual(["b"]);
  });

  it("orders habits around the ones it was not told about", () => {
    const three = addHabit(data, "c", "Swim", daily);
    expect(orderHabits(three, ["c", "a"]).habits.map(({ id }) => id)).toEqual([
      "c",
      "b",
      "a",
    ]);
    expect(orderHabits(three, ["gone", "b"]).habits).toHaveLength(3);
  });

  it("names the rules", () => {
    expect(
      (
        [
          daily,
          monThu,
          { kind: "weekly", times: 1 },
          { kind: "every", days: 3 },
        ] as HabitRule[]
      ).map(ruleLabel),
    ).toEqual(["Every day", "Mon, Thu", "1 time a week", "Every 3 days"]);
  });

  it("refuses data that it does not understand", () => {
    const good = habit(daily, "2026-12-28", "2026-12-27", "2026-12-28");
    const read = (...habits: unknown[]) =>
      parseHabits(JSON.stringify({ version: 1, habits }));
    expect(read(good).habits[0]?.done).toEqual(["2026-12-27", "2026-12-28"]);
    for (const bad of [
      { ...good, name: " " },
      { ...good, done: ["2026-02-30"] },
      { ...good, rule: { kind: "weekdays", days: [] } },
      { ...good, rule: { kind: "weekly", times: 8 } },
      { ...good, rule: { kind: "every", days: 0 } },
      { ...good, rule: { kind: "monthly" } },
    ])
      expect(() => read(bad)).toThrow();
    expect(() => read(good, good)).toThrow();
    expect(() => parseHabits('{"version":2,"habits":[]}')).toThrow();
  });
});
