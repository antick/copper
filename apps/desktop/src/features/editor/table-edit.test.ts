import { describe, expect, it } from "vitest";
import {
  cellSource,
  changeCell,
  changeTable,
  tableCells,
} from "../../../shared/table-edit";

const TABLE = "| A | B |\n| --- | ---: |\n| 1 | x \\| y |\n| 2 |";
const edited = (row: number, column: number, text: string, table = TABLE) => {
  const change = changeCell(table, row, column, text);
  return change
    ? table.slice(0, change.from) + change.insert + table.slice(change.to)
    : null;
};

describe("table edits", () => {
  it("changes only the text of one cell", () => {
    expect(edited(0, 1, "Total")).toBe(TABLE.replace("| B |", "| Total |"));
    expect(edited(1, 1, "a|b\nc")).toBe(TABLE.replace("x \\| y", "a\\|b c"));
    expect(edited(1, 0, "")).toBe(TABLE.replace("| 1 |", "|  |"));
    expect(edited(1, 1, "z", "a | b\n--- | ---\n1 | 2")).toBe(
      "a | b\n--- | ---\n1 | z",
    );
    expect(edited(1, 0, "z", "| a |\n| --- |\n||")).toBe(
      "| a |\n| --- |\n| z |",
    );
    expect(edited(9, 0, "z")).toBeNull();
  });

  it("fills a short row", () => {
    expect(edited(2, 1, "new")).toBe(TABLE.replace("| 2 |", "| 2 | new |"));
  });

  it("escapes bars once", () => {
    expect(cellSource("a \\| b | c")).toBe("a \\| b \\| c");
  });

  it("keeps a backslash at the end of a cell away from the bar", () => {
    const tight = "|a|b|\n|---|---|\n|1|2|";
    expect(edited(1, 0, "C:\\", tight)).toBe(tight.replace("|1|", "|C:\\ |"));
    expect(edited(1, 1, "C:\\", tight)).toBe(tight.replace("|2|", "|C:\\ |"));
    expect(edited(1, 0, "C:\\\\", tight)).toBe(
      tight.replace("|1|", "|C:\\\\|"),
    );
  });

  it("keeps the columns when a cell at the edge is cleared", () => {
    for (const table of [
      "Name | Price\n--- | ---\nTea | 3",
      "Name|Price\n---|---\nTea|3",
      "  | Name | Price\n  | --- | ---\n  | Tea | 3",
      "Name | Price |\n--- | --- |\nTea | 3 |",
    ])
      for (const row of [0, 1])
        for (const column of [0, 1]) {
          const cells = (text: string | null) =>
            tableCells(text?.split("\n")[row ? 2 : 0] ?? "").map(
              (cell) => cell.text,
            );
          const wanted = cells(table).map((text, at) =>
            at === column ? "" : text,
          );
          const cleared = edited(row, column, "", table) ?? "";
          expect(cells(cleared)).toEqual(wanted);
          // What is typed next goes into the same cell.
          wanted[column] = "New";
          expect(cells(edited(row, column, "New", cleared))).toEqual(wanted);
        }
  });

  it("keeps cells beyond the last column", () => {
    const wide = "| A | B |\n| --- | --- |\n| 1 | 2 | extra |";
    expect(changeTable(wide, { kind: "insert-row", at: 2 })).toBe(
      `${wide}\n|  |  |`,
    );
    expect(changeTable(wide, { kind: "delete-column", at: 0 })).toBe(
      "| B |\n| --- |\n| 2 | extra |",
    );
  });

  it("adds and removes rows and columns and keeps the alignment", () => {
    expect(changeTable(TABLE, { kind: "insert-row", at: 1 })).toBe(
      "| A | B |\n| --- | ---: |\n|  |  |\n| 1 | x \\| y |\n| 2 |  |",
    );
    expect(changeTable(TABLE, { kind: "delete-row", at: 2 })).toBe(
      "| A | B |\n| --- | ---: |\n| 1 | x \\| y |",
    );
    expect(changeTable(TABLE, { kind: "insert-column", at: 1 })).toBe(
      "| A | Column | B |\n| --- | --- | ---: |\n| 1 |  | x \\| y |\n| 2 |  |  |",
    );
    expect(changeTable(TABLE, { kind: "delete-column", at: 0 })).toBe(
      "| B |\n| ---: |\n| x \\| y |\n|  |",
    );
    expect(changeTable(TABLE, { kind: "delete-row", at: 0 })).toBeNull();
    expect(
      changeTable("| A |\n| --- |", { kind: "delete-column", at: 0 }),
    ).toBeNull();
  });
});
