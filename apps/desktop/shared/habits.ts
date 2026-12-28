import { moveDay, startOfWeek, weekdayOf } from "./calendar";
import { isDay } from "./note-todos";

/** When a habit is due. */
export type HabitRule =
  | { kind: "daily" }
  /** 0 is Sunday. */
  | { kind: "weekdays"; days: number[] }
  | { kind: "weekly"; times: number }
  | { kind: "every"; days: number };

export interface Habit {
  id: string;
  name: string;
  rule: HabitRule;
  archived?: boolean;
  /** Days with a check-in, in order. */
  done: string[];
}

export interface HabitData {
  version: 1;
  habits: Habit[];
}

export const NO_HABITS: HabitData = { version: 1, habits: [] };
export const LONGEST_GAP = 365;

const isDone = (habit: Habit, day: string) => habit.done.includes(day);

/** Check-ins in the week around a day, up to that day. */
export function doneInWeek(habit: Habit, day: string): number {
  const first = startOfWeek(day);
  return habit.done.filter((one) => one >= first && one <= day).length;
}

/**
 * Whether there is something to do on a day. A habit for a number of times in a
 * week is due until it has them, and one for every few days once they passed.
 */
export function isDutyOn(habit: Habit, day: string): boolean {
  const { rule } = habit;
  if (rule.kind === "daily") return true;
  if (rule.kind === "weekdays") return rule.days.includes(weekdayOf(day));
  if (rule.kind === "weekly")
    return isDone(habit, day) || doneInWeek(habit, day) < rule.times;
  const last = habit.done.filter((one) => one < day).at(-1);
  return !last || moveDay(last, rule.days) <= day;
}

/**
 * How long a habit goes well: in weeks for a number of times in a week, and in
 * check-ins for the others. Days without a duty do not end it, and today counts
 * only once it is done, because there is still time.
 */
export function streakOf(habit: Habit, today: string): number {
  const { rule } = habit;
  const done = habit.done.filter((day) => day <= today);
  const [first] = done;
  if (!first) return 0;
  let streak = 0;
  if (rule.kind === "weekly") {
    let week = startOfWeek(today);
    if (doneInWeek(habit, today) >= rule.times) streak += 1;
    for (
      week = moveDay(week, -7);
      doneInWeek(habit, moveDay(week, 6)) >= rule.times;
      week = moveDay(week, -7)
    )
      streak += 1;
    return streak;
  }
  if (rule.kind === "every") {
    let after = today;
    for (const day of [...done].reverse()) {
      if (moveDay(day, rule.days) < after) break;
      streak += 1;
      after = day;
    }
    return streak;
  }
  const days = new Set(done);
  for (let day = today; day >= first; day = moveDay(day, -1)) {
    if (days.has(day)) streak += 1;
    else if (day !== today && isDutyOn(habit, day)) break;
  }
  return streak;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function ruleLabel(rule: HabitRule): string {
  if (rule.kind === "daily") return "Every day";
  if (rule.kind === "weekdays")
    return rule.days.map((day) => WEEKDAYS[day]).join(", ");
  if (rule.kind === "weekly")
    return `${rule.times} ${rule.times === 1 ? "time" : "times"} a week`;
  return rule.days === 1 ? "Every day" : `Every ${rule.days} days`;
}

/** What Today says under a habit. */
export function habitStatus(habit: Habit, today: string): string {
  const { rule } = habit;
  const streak = streakOf(habit, today);
  if (rule.kind === "weekly")
    return [
      `${doneInWeek(habit, today)} of ${rule.times} this week`,
      ...(streak ? [`${streak} week streak`] : []),
    ].join(" · ");
  const label = streak
    ? rule.kind === "every" && rule.days > 1
      ? `${ruleLabel(rule)} · ${streak} in a row`
      : `${streak} day streak`
    : ruleLabel(rule);
  return isDutyOn(habit, today) || isDone(habit, today)
    ? label
    : `${label} · off today`;
}

const change = (
  data: HabitData,
  id: string,
  edit: (habit: Habit) => Habit,
): HabitData => ({
  ...data,
  habits: data.habits.map((habit) => (habit.id === id ? edit(habit) : habit)),
});

export function addHabit(
  data: HabitData,
  id: string,
  name: string,
  rule: HabitRule,
): HabitData {
  return { ...data, habits: [...data.habits, { id, name, rule, done: [] }] };
}

export const updateHabit = (
  data: HabitData,
  id: string,
  next: Partial<Pick<Habit, "name" | "rule" | "archived">>,
) => change(data, id, (habit) => ({ ...habit, ...next }));

/** Marks a day, or takes the mark away. The same call twice changes nothing. */
export const checkHabit = (
  data: HabitData,
  id: string,
  day: string,
  done: boolean,
) =>
  change(data, id, (habit) => ({
    ...habit,
    done: [
      ...habit.done.filter((one) => one !== day),
      ...(done ? [day] : []),
    ].sort(),
  }));

export const removeHabit = (data: HabitData, id: string): HabitData => ({
  ...data,
  habits: data.habits.filter((habit) => habit.id !== id),
});

/** Puts the named habits in this order. Others keep their place. */
export function orderHabits(
  data: HabitData,
  ids: readonly string[],
): HabitData {
  const named = new Set(ids);
  const next = ids.flatMap(
    (id) => data.habits.find((habit) => habit.id === id) ?? [],
  );
  return {
    ...data,
    habits: data.habits.map((habit) =>
      named.has(habit.id) ? (next.shift() ?? habit) : habit,
    ),
  };
}

const within = (value: unknown, least: number, most: number) =>
  Number.isSafeInteger(value) &&
  Number(value) >= least &&
  Number(value) <= most;

export function isRule(value: unknown): value is HabitRule {
  const rule = value as HabitRule | null;
  if (rule?.kind === "daily") return true;
  if (rule?.kind === "weekdays")
    return (
      Array.isArray(rule.days) &&
      rule.days.length > 0 &&
      rule.days.every((day) => within(day, 0, 6))
    );
  if (rule?.kind === "weekly") return within(rule.times, 1, 7);
  return rule?.kind === "every" && within(rule.days, 1, LONGEST_GAP);
}

const isHabit = (value: unknown): value is Habit => {
  const habit = value as Habit | null;
  return (
    typeof habit?.id === "string" &&
    habit.id !== "" &&
    typeof habit.name === "string" &&
    habit.name.trim() !== "" &&
    isRule(habit.rule) &&
    (habit.archived === undefined || typeof habit.archived === "boolean") &&
    Array.isArray(habit.done) &&
    habit.done.every((day) => typeof day === "string" && isDay(day))
  );
};

/** Reads the file. It throws instead of losing what it does not understand. */
export function parseHabits(raw: string): HabitData {
  const data = JSON.parse(raw) as HabitData | null;
  if (
    data?.version !== 1 ||
    !Array.isArray(data.habits) ||
    !data.habits.every(isHabit) ||
    new Set(data.habits.map(({ id }) => id)).size !== data.habits.length
  )
    throw new Error("Invalid habit data");
  // Someone can have added a day by hand at the end, or twice.
  for (const habit of data.habits) habit.done = [...new Set(habit.done)].sort();
  return data;
}
