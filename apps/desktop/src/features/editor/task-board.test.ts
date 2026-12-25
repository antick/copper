import { describe, expect, it } from "vitest";
import {
  addColumn,
  addTask,
  editTask,
  findBoards,
  moveColumn,
  moveTask,
  NEW_BOARD,
  parseBoard,
  removeColumn,
  renameColumn,
  withoutBoardMarks,
  writeBoard,
} from "../../../shared/task-board";

const TEXT = `Keep me

### To do
A note.

* [ ] Tram (12 Apr)
  with details
- [x] Jacket

### Done
- [X] Flights`;
const tasks = (board: ReturnType<typeof parseBoard>) =>
  board.columns.map(({ title, tasks }) => [
    title,
    ...tasks.map(({ text, done }) => `${done ? "x" : "-"} ${text}`),
  ]);

describe("task boards", () => {
  it("finds boards but not the ones in code", () => {
    const lines = `a\n${NEW_BOARD}\n\`\`\`\n${NEW_BOARD}\`\`\`\n<!-- task-board -->\nopen`;
    expect(findBoards(lines.split("\n"))).toEqual([{ start: 1, end: 7 }]);
  });

  it("keeps every line it doesn't understand", () => {
    const written = writeBoard(parseBoard(TEXT));
    expect(written).toBe(`Keep me

### To do
A note.

* [ ] Tram (12 Apr)
  with details
- [x] Jacket

### Done
- [x] Flights`);
    expect(writeBoard(parseBoard(written))).toBe(written);
  });

  it("keeps a column without a name through changes", () => {
    const source = "## To do\n- [ ] a\n\n## \n- [ ] b\n\n##\n- [ ] c";
    const board = parseBoard(
      writeBoard(editTask(parseBoard(source), 0, 0, { done: true })),
    );
    expect(tasks(board)).toEqual([
      ["To do", "x a"],
      ["", "- b"],
      ["", "- c"],
    ]);
    const named = writeBoard(addColumn(renameColumn(board, 2, "Later"), "New"));
    expect(named).toBe(
      "## To do\n- [x] a\n\n##\n- [ ] b\n\n## Later\n- [ ] c\n\n## New",
    );
  });

  it("reads a new board", () => {
    const inside = NEW_BOARD.split("\n").slice(1, -2).join("\n");
    expect(tasks(parseBoard(inside))).toEqual([["To do"], ["Doing"], ["Done"]]);
  });

  it("moves a task with its details and checks it in Done", () => {
    const board = parseBoard(TEXT);
    const done = moveTask(
      board,
      { column: 0, task: 0 },
      { column: 1, task: 0 },
    );
    expect(tasks(done)).toEqual([
      ["To do", "x Jacket"],
      ["Done", "x Tram (12 Apr)", "x Flights"],
    ]);
    expect(done.columns[1].tasks[0].rest).toEqual(["  with details"]);
    const back = moveTask(done, { column: 1, task: 0 }, { column: 0 });
    expect(tasks(back)[0]).toEqual(["To do", "x Jacket", "- Tram (12 Apr)"]);
  });

  it("reorders in a column and ignores a drop in place", () => {
    const board = parseBoard("## A\n- [ ] 1\n- [ ] 2\n- [ ] 3");
    const move = (task: number, to?: number) =>
      tasks(
        moveTask(board, { column: 0, task }, { column: 0, task: to }),
      )[0].slice(1);
    expect(move(0, 2)).toEqual(["- 2", "- 1", "- 3"]);
    expect(move(2, 0)).toEqual(["- 3", "- 1", "- 2"]);
    expect(move(0)).toEqual(["- 2", "- 3", "- 1"]);
    for (const same of [0, 1])
      expect(
        moveTask(board, { column: 0, task: 0 }, { column: 0, task: same }),
      ).toBe(board);
  });

  it("adds, edits and removes tasks and columns", () => {
    let board = parseBoard("## A\n- [ ] 1");
    board = addTask(board, 0, " two\nlines ");
    board = addColumn(board, "Done");
    board = addTask(board, 1, "x");
    board = editTask(board, 0, 0, { done: true });
    board = renameColumn(board, 0, "B");
    expect(tasks(board)).toEqual([
      ["B", "x 1", "- two lines"],
      ["Done", "x x"],
    ]);
    expect(tasks(moveColumn(board, 1, 0))[0][0]).toBe("Done");
    expect(tasks(editTask(board, 0, 0, { text: "" }))[0]).toEqual([
      "B",
      "- two lines",
    ]);
    expect(tasks(removeColumn(board, 0))).toHaveLength(1);
    expect(renameColumn(board, 0, " ")).toBe(board);
  });

  it("hides its comments from renderers, except in code", () => {
    expect(
      withoutBoardMarks(`${NEW_BOARD}\`\`\`\n<!-- task-board -->\n\`\`\``),
    ).toBe(
      "\n## To do\n\n## Doing\n\n## Done\n\n```\n<!-- task-board -->\n```",
    );
  });
});
