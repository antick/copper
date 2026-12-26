import { describe, expect, it } from "vitest";
import {
  cellSource,
  changeCell,
  changeTable,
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
