/**
 * Tidies a CSV table. Cells that keep their value are never written again, so
 * their quotes and spaces stay as they are in the file.
 */
import { type CsvCell, type CsvTable, csvCell } from "./csv";

export const MAX_PARTS = 20;
const EMPTY: CsvCell = { value: "", raw: "" };

/**
 * Rows that say the same as an earlier one, in all columns or in the chosen
 * ones. The first row holds the names and never counts.
 */
export function repeatedRows(
  table: CsvTable,
  columns?: readonly number[],
): Set<number> {
  const seen = new Set<string>();
  const repeated = new Set<number>();
  for (let row = 1; row < table.rows.length; row += 1) {
    const cells = table.rows[row];
    const values = columns
      ? columns.map((column) => cells[column]?.value ?? "")
      : cells.map(({ value }) => value);
    // A row that is cut short says the same as one with empty cells.
    while (values.at(-1) === "") values.pop();
    // The lengths keep `a,bc` and `ab,c` apart, whatever signs they hold.
    const key = values.map((value) => `${value.length}:${value}`).join("");
    if (seen.has(key)) repeated.add(row);
    else seen.add(key);
  }
  return repeated;
}

export const withoutRows = (
  table: CsvTable,
  rows: ReadonlySet<number>,
): CsvTable => ({
  ...table,
  rows: table.rows.filter((_, row) => !rows.has(row)),
});

/** Takes spaces away around the text of every cell. */
export function trimCells(table: CsvTable): {
  table: CsvTable;
  /** Changed cells as `row:column`. */
  changed: Set<string>;
} {
  const changed = new Set<string>();
  const rows = table.rows.map((cells, row) => {
    let next: CsvCell[] | undefined;
    cells.forEach(({ value }, column) => {
      const trimmed = value.trim();
      if (trimmed === value) return;
      changed.add(`${row}:${column}`);
      next ??= [...cells];
      next[column] = csvCell(trimmed, table.delimiter);
    });
    return next ?? cells;
  });
  return { table: { ...table, rows }, changed };
}

/** The last part holds the rest when a cell has more parts than fit. */
function partsOf(value: string, sign: string): string[] {
  const parts = value.split(sign);
  const kept =
    parts.length > MAX_PARTS
      ? [
          ...parts.slice(0, MAX_PARTS - 1),
          parts.slice(MAX_PARTS - 1).join(sign),
        ]
      : parts;
  return kept.map((part) => part.trim());
}

/**
 * Splits the text of a column at a sign. The parts go into new columns beside
 * it, and the column itself stays. Rows with fewer parts get empty cells.
 */
export function splitColumn(
  table: CsvTable,
  column: number,
  sign: string,
): { table: CsvTable; added: number } {
  if (!sign || table.rows.length < 2) return { table, added: 0 };
  const split = table.rows.map((cells) =>
    partsOf(cells[column]?.value ?? "", sign),
  );
  let added = 0;
  for (let row = 1; row < split.length; row += 1)
    added = Math.max(added, split[row].length);
  // One part each means that the sign is nowhere in the column.
  if (added < 2) return { table, added: 0 };
  const name = table.rows[0][column]?.value.trim() || `Column ${column + 1}`;
  const names =
    split[0].length === added && split[0].every(Boolean)
      ? split[0]
      : Array.from({ length: added }, (_, at) => `${name} ${at + 1}`);
  const rows = table.rows.map((cells, row) => {
    const next = [...cells];
    while (next.length <= column) next.push(EMPTY);
    const parts = row ? split[row] : names;
    next.splice(
      column + 1,
      0,
      ...Array.from({ length: added }, (_, at) =>
        parts[at] ? csvCell(parts[at], table.delimiter) : EMPTY,
      ),
    );
    return next;
  });
  return { table: { ...table, rows }, added };
}
