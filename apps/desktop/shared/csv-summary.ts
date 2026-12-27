/** What a column of a CSV table holds. */
import type { CsvTable } from "./csv";

export type ColumnKind = "number" | "date" | "yes-no" | "text" | "empty";

export interface ColumnSummary {
  kind: ColumnKind;
  /** Rows below the names, and how many of them have nothing here. */
  rows: number;
  empty: number;
  different: number;
  /** Filled cells that are not of the kind, such as a word among numbers. */
  others: number;
  /** As they are written in the file. */
  smallest?: string;
  largest?: string;
  average?: number;
  total?: number;
  /** Digits after the decimal sign that the numbers have. */
  decimals?: number;
  percent?: boolean;
  /** How numbers and dates spread, in parts of the same width. */
  spread?: { from: number; to: number; count: number }[];
  /** The values that stand in most cells. */
  common?: { value: string; count: number }[];
}

const PARTS = 10;
const COMMON = 5;
/** Longer numbers are ids, and would lose digits. */
const MAX_DIGITS = 15;

/** `1,234.5` in one way of writing numbers is `1.234,5` in the other. */
type Style = "point" | "comma";
const styled = (decimal: string, thousands: string) =>
  new RegExp(
    // Groups of three digits with one sign between them, or no groups.
    `^[-+−]?(?:[1-9]\\d{0,2}([${thousands}'’ \\u00a0\\u202f])\\d{3}(?:\\1\\d{3})*|0|[1-9]\\d*)(?:\\${decimal}\\d+)?$`,
  );
const STYLES: Record<Style, RegExp> = {
  point: styled(".", ","),
  comma: styled(",", "."),
};
/** Without any sign that could mean two things. */
const PLAIN = /^[-+−]?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[-+]?\d{1,2})?$/i;

const digitsOf = (text: string) => text.replace(/\D/g, "").length;

/**
 * Reads numbers the way the whole column writes them. When some cells can only
 * be `1,234.5` and others only `1.234,5`, just plain numbers count.
 */
export function numberReader(
  values: readonly string[],
): (value: string) => number | undefined {
  let percent = 0;
  let without = 0;
  let onlyPoint = 0;
  let onlyComma = 0;
  const bare = (value: string) => value.replace(/\s*%$/, "");
  for (const value of values) {
    const text = bare(value);
    const point = STYLES.point.test(text);
    const comma = STYLES.comma.test(text);
    if (!point && !comma && !PLAIN.test(text)) continue;
    if (text === value) without += 1;
    else percent += 1;
    if (point && !comma) onlyPoint += 1;
    if (comma && !point) onlyComma += 1;
  }
  const style: Style | undefined =
    onlyPoint && onlyComma ? undefined : onlyComma ? "comma" : "point";
  // A sign for percent on some numbers only does not mean the same thing.
  const allPercent = percent > 0 && !without;
  return (value) => {
    const text = bare(value);
    if ((text !== value) !== allPercent || digitsOf(text) > MAX_DIGITS)
      return undefined;
    const minus = (written: string) => written.replace("−", "-");
    if (PLAIN.test(text) && style !== "comma") return Number(minus(text));
    if (!style || !STYLES[style].test(text)) return undefined;
    const whole = text.replace(/['’ \u00a0\u202f]/g, "");
    return Number(
      minus(
        style === "point"
          ? whole.replaceAll(",", "")
          : whole.replaceAll(".", "").replace(",", "."),
      ),
    );
  };
}

const ISO =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[-+]\d{2}:?\d{2})?)?$/;
const WRITTEN = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4})$/;

function dayOf(year: number, month: number, day: number): number | undefined {
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? time
    : undefined;
}

/** Reads dates. `3/4/2026` counts when another cell shows which one is the day. */
export function dateReader(
  values: readonly string[],
): (value: string) => number | undefined {
  let dayFirst = false;
  let monthFirst = false;
  for (const value of values) {
    const match = WRITTEN.exec(value);
    if (!match) continue;
    if (Number(match[1]) > 12 || match[2] === ".") dayFirst = true;
    if (Number(match[3]) > 12) monthFirst = true;
  }
  return (value) => {
    const iso = ISO.exec(value);
    if (iso) {
      const [, year, month, day, hour = "0", minute = "0", second = "0", zone] =
        iso;
      const start = dayOf(Number(year), Number(month), Number(day));
      if (start === undefined || Number(hour) > 23 || Number(minute) > 59)
        return undefined;
      const [, sign, hours, minutes] =
        /^([-+])(\d{2}):?(\d{2})$/.exec(zone ?? "") ?? [];
      const shift = sign
        ? (Number(hours) * 60 + Number(minutes)) * (sign === "-" ? -1 : 1)
        : 0;
      return (
        start +
        ((Number(hour) * 60 + Number(minute) - shift) * 60 + Number(second)) *
          1000
      );
    }
    const match = dayFirst === monthFirst ? null : WRITTEN.exec(value);
    if (!match) return undefined;
    const [one, two, year] = [match[1], match[3], match[4]].map(Number);
    return dayFirst ? dayOf(year, two, one) : dayOf(year, one, two);
  };
}

const ANSWERS = [
  ["true", "false"],
  ["yes", "no"],
  ["y", "n"],
];

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

function spreadOf(numbers: readonly number[], whole: boolean) {
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const number of numbers) {
    if (number < low) low = number;
    if (number > high) high = number;
  }
  if (low === high) return [{ from: low, to: high, count: numbers.length }];
  // A few whole numbers, such as marks from 1 to 5, get a part each.
  const each = whole && high - low < PARTS;
  const parts = each ? high - low + 1 : PARTS;
  const size = each ? 1 : (high - low) / PARTS;
  const spread = Array.from({ length: parts }, (_, at) => ({
    from: low + at * size,
    to: each ? low + at : at === parts - 1 ? high : low + (at + 1) * size,
    count: 0,
  }));
  for (const number of numbers)
    spread[Math.min(parts - 1, Math.floor((number - low) / size))].count += 1;
  return spread;
}

/** Looks at every row of the table, whatever a filter shows. */
export function summarizeColumn(
  table: CsvTable,
  column: number,
): ColumnSummary {
  const counts = new Map<string, number>();
  let filled = 0;
  for (let row = 1; row < table.rows.length; row += 1) {
    const value = table.rows[row][column]?.value ?? "";
    if (!value.trim()) continue;
    filled += 1;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const rows = Math.max(0, table.rows.length - 1);
  const summary: ColumnSummary = {
    kind: "empty",
    rows,
    empty: rows - filled,
    different: counts.size,
    others: 0,
  };
  if (!filled) return summary;
  // Each value is read once, however often it stands in the column.
  const written = [...counts].map(([value, count]) => ({
    value,
    text: value.trim(),
    count,
  }));
  const texts = written.map(({ text }) => text);
  const read = (reader: (value: string) => number | undefined) =>
    written.flatMap(({ value, text, count }) => {
      const amount = reader(text);
      return amount === undefined ? [] : [{ value, text, count, amount }];
    });
  const cells = (items: readonly { count: number }[]) =>
    items.reduce((sum, { count }) => sum + count, 0);
  const common = () =>
    [...written]
      .sort((a, b) => b.count - a.count || collator.compare(a.value, b.value))
      .slice(0, COMMON)
      .map(({ value, count }) => ({ value, count }));

  for (const kind of ["number", "date"] as const) {
    const found = read(
      kind === "number" ? numberReader(texts) : dateReader(texts),
    );
    const count = cells(found);
    // More than half of the cells decide what the column is.
    if (count * 2 <= filled) continue;
    let [small, large] = [found[0], found[0]];
    let total = 0;
    let decimals = 0;
    const amounts: number[] = [];
    for (const item of found) {
      if (item.amount < small.amount) small = item;
      if (item.amount > large.amount) large = item;
      total += item.amount * item.count;
      for (let at = 0; at < item.count; at += 1) amounts.push(item.amount);
      if (kind === "number" && !Number.isInteger(item.amount))
        decimals = Math.max(
          decimals,
          Math.min(6, String(item.amount).split(".")[1]?.length ?? 0),
        );
    }
    return {
      ...summary,
      kind,
      others: filled - count,
      smallest: small.text,
      largest: large.text,
      spread: spreadOf(amounts, kind === "number" && !decimals),
      ...(kind === "number"
        ? {
            total,
            average: total / count,
            decimals,
            ...(small.text.endsWith("%") ? { percent: true } : {}),
          }
        : {}),
    };
  }
  for (const pair of ANSWERS) {
    const found = written.filter(({ text }) =>
      pair.includes(text.toLowerCase()),
    );
    const count = cells(found);
    if (count * 2 > filled)
      return {
        ...summary,
        kind: "yes-no",
        others: filled - count,
        common: common(),
      };
  }
  let [small, large] = [written[0], written[0]];
  for (const item of written) {
    if (collator.compare(item.text, small.text) < 0) small = item;
    if (collator.compare(item.text, large.text) > 0) large = item;
  }
  return {
    ...summary,
    kind: "text",
    smallest: small.text,
    largest: large.text,
    // When every value stands once, none is common.
    ...(counts.size < filled ? { common: common() } : {}),
  };
}
