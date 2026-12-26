/** Reads and changes Markdown tables. Every function returns new text. */

export type Align = "left" | "center" | "right" | "";

export interface TableCell {
  /** What the cell says, with `\|` shown as a bar. */
  text: string;
  /** The same as written. */
  raw: string;
  /** Column of the line where the text starts. */
  at: number;
}

/** Splits a table row at its pipes. An escaped pipe is part of a cell. */
export function tableCells(line: string): TableCell[] {
  const cells: TableCell[] = [];
  let start = 0;
  const push = (end: number) => {
    const part = line.slice(start, end);
    const raw = part.trim();
    const lead = part.length - part.trimStart().length;
    cells.push({
      text: raw.replaceAll("\\|", "|"),
      raw,
      at: raw ? start + lead : Math.min(end, start + 1),
    });
  };
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === "\\") index += 1;
    else if (line[index] === "|") {
      if (line.slice(0, index).trim()) push(index);
      start = index + 1;
    }
  }
  if (line.slice(start).trim()) push(line.length);
  return cells;
}

const DELIMITER =
  /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

/** How the columns are aligned, or null when the line is not a divider. */
export function tableAlignments(line: string): Align[] | null {
  if (!line.includes("|") || !DELIMITER.test(line)) return null;
  return tableCells(line).map(({ text }) => {
    const left = text.startsWith(":");
    const right = text.endsWith(":");
    return left && right ? "center" : right ? "right" : left ? "left" : "";
  });
}

interface Table {
  indent: string;
  align: Align[];
  /** The header is the first row. Cells are as written. */
  rows: string[][];
}

function readTable(text: string): Table {
  const lines = text.split("\n");
  const align = tableAlignments(lines[1] ?? "") ?? [];
  return {
    indent: /^\s*/.exec(lines[0] ?? "")?.[0] ?? "",
    align,
    rows: lines
      .filter((_, index) => index !== 1)
      .map((line) => {
        const cells = tableCells(line);
        // Cells after the last column are not drawn, but they stay in the note.
        return Array.from(
          { length: Math.max(align.length, cells.length) },
          (_, column) => cells[column]?.raw ?? "",
        );
      }),
  };
}

const DIVIDERS: Record<Align, string> = {
  "": "---",
  left: ":---",
  center: ":---:",
  right: "---:",
};

function writeTable({ indent, align, rows }: Table): string {
  const row = (cells: readonly string[]) =>
    `${indent}| ${cells.join(" | ")} |`.replace(/\| {2}\|/g, "|  |");
  const [header = [], ...body] = rows;
  return [
    row(header),
    row(align.map((side) => DIVIDERS[side])),
    ...body.map(row),
  ].join("\n");
}

/** One line of text for a cell, with its bars escaped. */
export function cellSource(text: string): string {
  return text
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/(\\*)\|/g, (_, slashes: string) =>
      slashes.length % 2 ? `${slashes}|` : `${slashes}\\|`,
    )
    .trim();
}

/** The smallest change that gives a cell new text. Row 0 is the header. */
export function changeCell(
  table: string,
  row: number,
  column: number,
  text: string,
): { from: number; to: number; insert: string } | null {
  const lines = table.split("\n");
  const index = row ? row + 1 : 0;
  const line = lines[index];
  if (line === undefined) return null;
  const start = lines
    .slice(0, index)
    .reduce((length, item) => length + item.length + 1, 0);
  const cells = tableCells(line);
  const cell = cells[column];
  const insert = cellSource(text);
  if (cell?.raw) {
    const to = cell.at + cell.raw.length;
    // A backslash right before the bar would make the bar part of the text.
    const open = line[to] === "|" && /(?:^|[^\\])(?:\\\\)*\\$/.test(insert);
    // Without an outer bar, an empty cell at the edge would not count as one.
    const first = !insert && !line.slice(0, cell.at).trim() ? "| " : "";
    const last = !insert && !line.slice(to).trim() ? " |" : "";
    return {
      from: start + cell.at,
      to: start + to,
      insert: `${first}${insert}${open ? " " : ""}${last}`,
    };
  }
  if (cell && line.includes("|")) {
    // Empty: everything between its pipes.
    const from = line.lastIndexOf("|", cell.at - 1) + 1;
    const bar = line.indexOf("|", cell.at);
    const to = bar < 0 ? line.length : bar;
    return { from: start + from, to: start + to, insert: ` ${insert} ` };
  }
  // A short row gets the cells it is missing.
  const filled = [
    ...cells.map(({ raw }) => raw),
    ...Array.from({ length: column - cells.length }, () => ""),
    insert,
  ];
  const indent = /^\s*/.exec(line)?.[0] ?? "";
  return {
    from: start,
    to: start + line.length,
    insert: `${indent}| ${filled.join(" | ")} |`,
  };
}

export type TableChange =
  | { kind: "insert-row"; at: number }
  | { kind: "delete-row"; at: number }
  | { kind: "insert-column"; at: number }
  | { kind: "delete-column"; at: number }
  | { kind: "move-row"; from: number; to: number }
  | { kind: "move-column"; from: number; to: number }
  /** Puts text into cells and makes the table larger when it has to. */
  | { kind: "fill"; row: number; column: number; cells: string[][] }
  | { kind: "align"; column: number; side: Align };

/**
 * Changes the shape of a table. Row 0 is the header, which stays. Returns null
 * when nothing would be left or changed.
 */
export function changeTable(text: string, change: TableChange): string | null {
  const table = readTable(text);
  const { align, rows } = table;
  switch (change.kind) {
    case "insert-row":
      rows.splice(
        Math.max(1, change.at),
        0,
        align.map(() => ""),
      );
      break;
    case "delete-row":
      if (change.at < 1 || change.at >= rows.length) return null;
      rows.splice(change.at, 1);
      break;
    case "insert-column":
      align.splice(change.at, 0, "");
      rows.forEach((row, index) => {
        row.splice(change.at, 0, index ? "" : "Column");
      });
      break;
    case "delete-column":
      if (align.length < 2 || !(change.at in align)) return null;
      align.splice(change.at, 1);
      for (const row of rows) row.splice(change.at, 1);
      break;
    case "move-row": {
      const { from, to } = change;
      if (from < 1 || to < 1 || from === to) return null;
      if (from >= rows.length || to >= rows.length) return null;
      rows.splice(to, 0, ...rows.splice(from, 1));
      break;
    }
    case "move-column": {
      const { from, to } = change;
      if (from === to || !(from in align) || !(to in align)) return null;
      align.splice(to, 0, ...align.splice(from, 1));
      for (const row of rows) {
        // A short row has nothing to move past its end.
        while (row.length < align.length) row.push("");
        row.splice(to, 0, ...row.splice(from, 1));
      }
      break;
    }
    case "fill": {
      const { row: top, column: left, cells } = change;
      const width = left + Math.max(0, ...cells.map((line) => line.length));
      while (align.length < width) {
        align.push("");
        rows.forEach((row, index) => {
          row[align.length - 1] = index ? "" : "Column";
        });
      }
      cells.forEach((line, index) => {
        rows[top + index] ??= align.map(() => "");
        line.forEach((text, column) => {
          rows[top + index][left + column] = cellSource(text);
        });
      });
      break;
    }
    case "align":
      if (align[change.column] === change.side) return null;
      align[change.column] = change.side;
  }
  return writeTable(table);
}
