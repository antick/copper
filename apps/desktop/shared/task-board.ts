/**
 * A task board is an ordinary checklist under headings, between two comments.
 * Other apps show the headings and tasks and hide the comments.
 */
import { fenceTracker } from "./markdown-code";

export const BOARD_START = "<!-- task-board -->";
export const BOARD_END = "<!-- /task-board -->";
export const NEW_BOARD = `${BOARD_START}\n## To do\n\n## Doing\n\n## Done\n${BOARD_END}\n`;

const START = /^\s*<!--\s*task-board\s*-->\s*$/;
const END = /^\s*<!--\s*\/task-board\s*-->\s*$/;
// A heading can have no text, and then needs no space after its marks.
const HEADING = /^( {0,3}#{1,6}(?:\s+|$))(.*?)\s*$/;
const TASK = /^([-*+]\s+)\[([ xX])\](?:\s+(.*))?$/;
const DONE = /^(?:done|complete|completed|finished)$/i;

export interface BoardTask {
  done: boolean;
  text: string;
  /** The list mark as it was written. */
  mark: string;
  /** Lines below the task that belong to it, such as notes. */
  rest: string[];
}
export interface BoardColumn {
  title: string;
  /** The heading marks as they were written. */
  mark: string;
  /** Lines between the heading and the first task. */
  rest: string[];
  tasks: BoardTask[];
}
export interface TaskBoard {
  /** Lines before the first heading. */
  rest: string[];
  columns: BoardColumn[];
}

/** Line numbers, from 0, of each board's comments in a note. */
export function findBoards(
  lines: Iterable<string>,
): { start: number; end: number }[] {
  const boards: { start: number; end: number }[] = [];
  const inFence = fenceTracker();
  let start = -1;
  let number = -1;
  for (const line of lines) {
    number += 1;
    if (inFence(line)) continue;
    if (START.test(line)) start = number;
    else if (start >= 0 && END.test(line)) {
      boards.push({ start, end: number });
      start = -1;
    }
  }
  return boards;
}

const withoutBlankEnds = (lines: string[]) => {
  let from = 0;
  let to = lines.length;
  while (from < to && !lines[from].trim()) from += 1;
  while (to > from && !lines[to - 1].trim()) to -= 1;
  return lines.slice(from, to);
};

/** Reads the lines between the comments. Nothing in them is left out. */
export function parseBoard(text: string): TaskBoard {
  const board: TaskBoard = { rest: [], columns: [] };
  const inFence = fenceTracker();
  let rest = board.rest;
  for (const line of text.split("\n")) {
    const code = inFence(line);
    const heading = code ? null : HEADING.exec(line);
    const column = board.columns.at(-1);
    const task = code || !column ? null : TASK.exec(line);
    if (heading) {
      rest = [];
      board.columns.push({
        mark: heading[1],
        title: heading[2],
        rest,
        tasks: [],
      });
    } else if (task && column) {
      rest = [];
      column.tasks.push({
        mark: task[1],
        done: task[2] !== " ",
        text: (task[3] ?? "").trim(),
        rest,
      });
    } else rest.push(line);
  }
  board.rest = withoutBlankEnds(board.rest);
  for (const column of board.columns) {
    column.rest = withoutBlankEnds(column.rest);
    for (const task of column.tasks) task.rest = withoutBlankEnds(task.rest);
  }
  return board;
}

export function writeBoard(board: TaskBoard): string {
  const parts = board.columns.map((column) => {
    const tasks = column.tasks.flatMap((task) => [
      `${task.mark}[${task.done ? "x" : " "}] ${task.text}`.trimEnd(),
      ...task.rest,
    ]);
    return [
      `${column.mark}${/\s$/.test(column.mark) ? "" : " "}${column.title}`.trimEnd(),
      ...(column.rest.length ? [...column.rest, ""] : []),
      ...tasks,
    ].join("\n");
  });
  if (board.rest.length) parts.unshift(board.rest.join("\n"));
  return parts.join("\n\n");
}

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ").trim();

const change = (
  board: TaskBoard,
  at: number,
  edit: (column: BoardColumn) => BoardColumn,
): TaskBoard => ({
  ...board,
  columns: board.columns.map((column, index) =>
    index === at ? edit(column) : column,
  ),
});

export function addTask(board: TaskBoard, column: number, text: string) {
  const value = oneLine(text);
  if (!value) return board;
  return change(board, column, (item) => ({
    ...item,
    tasks: [
      ...item.tasks,
      {
        mark: "- ",
        done: DONE.test(item.title.trim()),
        text: value,
        rest: [],
      },
    ],
  }));
}

/** Changes a task. An empty text removes it with the lines below it. */
export function editTask(
  board: TaskBoard,
  column: number,
  task: number,
  patch: { text?: string; done?: boolean },
) {
  const text = patch.text === undefined ? undefined : oneLine(patch.text);
  return change(board, column, (item) => ({
    ...item,
    tasks:
      text === ""
        ? item.tasks.filter((_, index) => index !== task)
        : item.tasks.map((current, index) =>
            index === task
              ? { ...current, ...patch, ...(text ? { text } : {}) }
              : current,
          ),
  }));
}

/**
 * Moves a task before another one, or to the end. A task is checked when it
 * enters a column for finished work and unchecked when it leaves one.
 */
export function moveTask(
  board: TaskBoard,
  from: { column: number; task: number },
  to: { column: number; task?: number },
): TaskBoard {
  const source = board.columns[from.column];
  const target = board.columns[to.column];
  const task = source?.tasks[from.task];
  if (!task || !target) return board;
  const same = from.column === to.column;
  let at = to.task ?? target.tasks.length;
  if (same && at > from.task) at -= 1;
  if (same && at === from.task) return board;
  const wasDone = DONE.test(source.title.trim());
  const isDone = DONE.test(target.title.trim());
  const moved = wasDone === isDone ? task : { ...task, done: isDone };
  const without = change(board, from.column, (item) => ({
    ...item,
    tasks: item.tasks.filter((_, index) => index !== from.task),
  }));
  return change(without, to.column, (item) => ({
    ...item,
    tasks: [...item.tasks.slice(0, at), moved, ...item.tasks.slice(at)],
  }));
}

export function addColumn(board: TaskBoard, title: string): TaskBoard {
  const value = oneLine(title);
  if (!value) return board;
  const mark = board.columns.at(-1)?.mark ?? "## ";
  return {
    ...board,
    columns: [...board.columns, { mark, title: value, rest: [], tasks: [] }],
  };
}

export function renameColumn(board: TaskBoard, column: number, title: string) {
  const value = oneLine(title);
  return value
    ? change(board, column, (item) => ({ ...item, title: value }))
    : board;
}

export function moveColumn(board: TaskBoard, from: number, to: number) {
  if (to < 0 || to >= board.columns.length || from === to) return board;
  const columns = [...board.columns];
  columns.splice(to, 0, ...columns.splice(from, 1));
  return { ...board, columns };
}

export function removeColumn(board: TaskBoard, column: number): TaskBoard {
  return {
    ...board,
    columns: board.columns.filter((_, index) => index !== column),
  };
}

/** The note without the comments, which renderers would show as text. */
export function withoutBoardMarks(markdown: string): string {
  if (!markdown.includes("task-board")) return markdown;
  const inFence = fenceTracker();
  return markdown
    .split("\n")
    .map((line) =>
      !inFence(line) && (START.test(line) || END.test(line)) ? "" : line,
    )
    .join("\n");
}
