import { localDay } from "./local-day";

/** Where the note of a day is. The name can hold folders, such as YYYY/MM. */
export function dailyNotePath(
  folder: string,
  name: string,
  day: Date,
  format: (day: Date, pattern: string) => string,
): string {
  const place = [folder, format(day, name.trim() || "YYYY-MM-DD")]
    .join("/")
    .replace(/[<>:"|?*\\]/g, "-")
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part && part !== "." && part !== "..")
    .join("/");
  return `${place}.md`;
}

/** The day of a daily note, found by trying the days around today. */
export function dayOfNote(
  path: string,
  pathOf: (day: Date) => string,
  now = new Date(),
  reach = 3_660,
): Date | undefined {
  for (let step = 0; step <= reach; step += 1)
    for (const sign of step ? [-1, 1] : [1]) {
      const day = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + sign * step,
      );
      if (pathOf(day) === path) return day;
    }
  return undefined;
}

/** The nearest day before or after with a note, or simply the next day. */
export function neighborDay(
  day: Date,
  direction: 1 | -1,
  exists: (day: Date) => boolean,
  now = new Date(),
): Date | undefined {
  const at = new Date(day);
  const today = localDay(now);
  for (let step = 0; step < 3_660; step += 1) {
    at.setDate(at.getDate() + direction);
    if (exists(at)) return new Date(at);
    // Today's note can be made, also when it does not exist yet.
    if (localDay(at) === today) return new Date(at);
  }
  return undefined;
}
