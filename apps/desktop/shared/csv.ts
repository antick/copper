/** Reads and writes comma or tab separated text without touching other cells. */

export interface CsvCell {
  value: string;
  /** How the cell is written in the file. */
  raw: string;
}

export interface CsvTable {
  delimiter: string;
  rows: CsvCell[][];
  /** The file ends with a line break. */
  ended: boolean;
}

export const DELIMITERS = [
  ["\t", "Tab"],
  [";", "Semicolon"],
  ["|", "Bar"],
  [",", "Comma"],
] as const;

/**
 * The separator that splits each of the first lines alike. A comma also stands
 * in numbers such as `1,5`, so counting all of them is not enough.
 */
export function guessDelimiter(text: string, path = ""): string {
  if (/\.tsv$/i.test(path)) return "\t";
  const lines = text
    .slice(0, 4096)
    .replace(/"[^"]*("|$)/g, "")
    .split("\n")
    .slice(0, text.length > 4096 ? -1 : undefined)
    .filter((line) => line.trim());
  const counts = DELIMITERS.map(([sign]) => ({
    sign,
    counts: lines.map((line) => line.split(sign).length - 1),
  }));
  const alike = counts.find(
    ({ counts: [first = 0, ...rest] }) =>
      first > 0 && rest.every((count) => count === first),
  );
  if (alike) return alike.sign;
  // Lines of different lengths: the names in the first one hold no numbers.
  const most = (of: (counts: number[]) => number) =>
    [...counts]
      .reverse()
      .reduce<{ sign: string; count: number }>(
        (best, { sign, counts }) =>
          of(counts) > best.count ? { sign, count: of(counts) } : best,
        { sign: "", count: 0 },
      ).sign;
  return (
    most(([first = 0]) => first) ||
    most((all) => all.reduce((sum, count) => sum + count, 0)) ||
    ","
  );
}

export function parseCsv(text: string, delimiter: string): CsvTable {
  const rows: CsvCell[][] = [];
  let row: CsvCell[] = [];
  let at = 0;
  const ended = text.endsWith("\n");
  const source = ended ? text.slice(0, -1) : text;
  if (!source && !ended) return { delimiter, rows, ended };
  for (;;) {
    const start = at;
    let value: string;
    if (source[at] === '"') {
      value = "";
      at += 1;
      for (;;) {
        const quote = source.indexOf('"', at);
        if (quote < 0) {
          value += source.slice(at);
          at = source.length;
          break;
        }
        value += source.slice(at, quote);
        at = quote + 1;
        if (source[at] !== '"') break;
        value += '"';
        at += 1;
      }
      // Text after the closing quote belongs to the cell too.
      const rest = at;
      while (
        at < source.length &&
        source[at] !== delimiter &&
        source[at] !== "\n"
      )
        at += 1;
      value += source.slice(rest, at);
    } else {
      while (
        at < source.length &&
        source[at] !== delimiter &&
        source[at] !== "\n"
      )
        at += 1;
      value = source.slice(start, at);
    }
    row.push({ value, raw: source.slice(start, at) });
    if (at >= source.length) break;
    if (source[at] === "\n") {
      rows.push(row);
      row = [];
    }
    at += 1;
  }
  rows.push(row);
  return { delimiter, rows, ended };
}

export function csvCell(value: string, delimiter: string): CsvCell {
  const quoted =
    value.includes(delimiter) || /["\n]/.test(value) || /^\s|\s$/.test(value);
  return { value, raw: quoted ? `"${value.replaceAll('"', '""')}"` : value };
}

export function writeCsv({ rows, delimiter, ended }: CsvTable): string {
  const text = rows
    .map((row) => row.map(({ raw }) => raw).join(delimiter))
    .join("\n");
  return ended ? `${text}\n` : text;
}

/** Changes one cell. A short row grows up to the cell. */
export function withCell(
  table: CsvTable,
  row: number,
  column: number,
  value: string,
): CsvTable {
  const cells = [...(table.rows[row] ?? [])];
  while (cells.length < column) cells.push({ value: "", raw: "" });
  cells[column] = csvCell(value, table.delimiter);
  const rows = [...table.rows];
  rows[row] = cells;
  return { ...table, rows };
}

export function withoutRow(table: CsvTable, row: number): CsvTable {
  return { ...table, rows: table.rows.filter((_, index) => index !== row) };
}

/** Puts an empty row at a place, as wide as the first row. */
export function withRow(table: CsvTable, at: number): CsvTable {
  const width = Math.max(1, table.rows[0]?.length ?? 1);
  const rows = [...table.rows];
  rows.splice(
    at,
    0,
    Array.from({ length: width }, () => ({ value: "", raw: "" })),
  );
  return { ...table, rows };
}

export function withoutColumn(table: CsvTable, column: number): CsvTable {
  return {
    ...table,
    rows: table.rows.map((row) => row.filter((_, index) => index !== column)),
  };
}

export function withColumn(
  table: CsvTable,
  at: number,
  name: string,
): CsvTable {
  return {
    ...table,
    rows: table.rows.map((row, index) => {
      const cells = [...row];
      while (cells.length < at) cells.push({ value: "", raw: "" });
      cells.splice(
        at,
        0,
        index ? { value: "", raw: "" } : csvCell(name, table.delimiter),
      );
      return cells;
    }),
  };
}

const NUMBER = /^[-+]?[\d\s.,']+%?$/;

/** Compares cells as numbers or dates when both are, and as text if not. */
export function compareCells(a: string, b: string): number {
  if (!a.trim() || !b.trim()) return Number(!a.trim()) - Number(!b.trim()) || 0;
  if (NUMBER.test(a) && NUMBER.test(b)) {
    const [left, right] = [amountOf(a), amountOf(b)];
    if (!Number.isNaN(left) && !Number.isNaN(right)) return left - right;
  }
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/** Reads `1,234.5`, `1.234,5` and `12 %` as amounts. */
export function amountOf(text: string): number {
  const digits = text.replace(/[\s'%]/g, "");
  const comma = digits.lastIndexOf(",");
  const point = digits.lastIndexOf(".");
  if (comma >= 0 && point >= 0)
    return Number(
      comma > point
        ? digits.replaceAll(".", "").replace(",", ".")
        : digits.replaceAll(",", ""),
    );
  if (comma >= 0)
    return Number(
      /^[-+]?\d{1,3}(,\d{3})+$/.test(digits)
        ? digits.replaceAll(",", "")
        : digits.replace(",", "."),
    );
  return Number(digits);
}
