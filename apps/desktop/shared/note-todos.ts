/** Checkboxes that people write in notes, with their due date and priority. */

import { localDay } from "./local-day";
import { bodyStart, fenceTracker } from "./markdown-code";
import { BLOCK_ID } from "./note-syntax";
import { nextRepeat, parseRepeat, repeatText } from "./repeat";
import { findBoards } from "./task-board";

export const TODO_PRIORITIES = ["urgent", "high", "medium", "low"] as const;
export type TodoPriority = (typeof TODO_PRIORITIES)[number];

export interface NoteTodo {
  /** Counted from 1, like an editor does. */
  line: number;
  /** The whole line as written. It finds the to-do again before a change. */
  raw: string;
  /** What to do, without the due date, the priority and the block id. */
  text: string;
  done: boolean;
  /** `YYYY-MM-DD`. */
  due: string | null;
  priority: TodoPriority | null;
  /** The rule as written, also when Copper does not know it. */
  repeat?: string;
  tags: string[];
}

const TODO =
  /^([ \t]*(?:>[ \t]*)*(?:[-*+]|\d{1,9}[.)])[ \t]+\[)([ xX])(\][ \t]+)(.*?)([ \t]*\r?)$/;
const DUE_FIELD = /[ \t]*\[due::[ \t]*([^\]]*)\]/i;
const DUE_MARK = /[ \t]*📅[ \t]*(\d{4}-\d{2}-\d{2})/u;
const PRIORITY_FIELD = /[ \t]*\[priority::[ \t]*([^\]]*)\]/i;
const REPEAT_FIELD = /[ \t]*\[repeat::[ \t]*([^\]]*)\]/i;
const TAG = /(?:^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gu;

/** A block id only counts at the end of its line, so it always stays there. */
function splitBlockId(written: string): [text: string, id: string] {
  const at = BLOCK_ID.exec(written)?.index ?? written.length;
  return [written.slice(0, at), written.slice(at).trim()];
}

export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export function parseTodo(raw: string, line: number): NoteTodo | null {
  const match = TODO.exec(raw);
  if (!match) return null;
  const [written] = splitBlockId(match[4] ?? "");
  const due = (DUE_FIELD.exec(written) ?? DUE_MARK.exec(written))?.[1]?.trim();
  const priority = PRIORITY_FIELD.exec(written)?.[1]?.trim().toLowerCase();
  const text = written
    .replace(DUE_FIELD, "")
    .replace(DUE_MARK, "")
    .replace(PRIORITY_FIELD, "")
    .replace(REPEAT_FIELD, "")
    .trim();
  if (!text) return null;
  const repeat = REPEAT_FIELD.exec(written)?.[1]?.trim();
  return {
    line,
    raw,
    text,
    done: match[2] !== " ",
    due: due && isDay(due) ? due : null,
    priority: TODO_PRIORITIES.find((item) => item === priority) ?? null,
    ...(repeat ? { repeat } : {}),
    tags: [...text.matchAll(TAG)].flatMap((tag) => tag[1] ?? []),
  };
}

/** The to-dos of a note. Code, properties and task boards have none. */
export function findTodos(source: string): NoteTodo[] {
  // Most notes have no checkbox at all.
  if (!/\[[ xX]\]/.test(source)) return [];
  const lines = source.split("\n");
  const first = bodyStart(lines);
  const boards = findBoards(lines);
  const inFence = fenceTracker();
  return lines.flatMap((line, index) => {
    if (index < first || inFence(line)) return [];
    if (boards.some(({ start, end }) => index >= start && index <= end))
      return [];
    return parseTodo(line, index + 1) ?? [];
  });
}

export interface TodoChange {
  done?: boolean;
  /** Null removes the date. */
  due?: string | null;
  priority?: TodoPriority | null;
  /** Null removes the rule. */
  repeat?: string | null;
  /** Takes back the to-do that a repeat added above this one. */
  undo?: { raw: string; next: string };
}

/** Leaves out every match. One that stays would count before a new value. */
const without = (text: string, field: RegExp) =>
  text.replace(new RegExp(field, `g${field.flags}`), "");

/** Writes a change into the to-do's own line. The other words stay. */
export function changeTodoLine(raw: string, change: TodoChange): string {
  const match = TODO.exec(raw);
  if (!match) return raw;
  const [, open = "", box = " ", close = "", , end = ""] = match;
  let [text, id] = splitBlockId(match[4] ?? "");
  if (change.due !== undefined) {
    text = without(without(text, DUE_FIELD), DUE_MARK).trimEnd();
    if (change.due) text += ` [due:: ${change.due}]`;
  }
  if (change.priority !== undefined) {
    text = without(text, PRIORITY_FIELD).trimEnd();
    if (change.priority) text += ` [priority:: ${change.priority}]`;
  }
  if (change.repeat !== undefined) {
    text = without(text, REPEAT_FIELD).trimEnd();
    if (change.repeat) text += ` [repeat:: ${change.repeat}]`;
  }
  if (id) text += ` ${id}`;
  const mark =
    change.done === undefined || change.done === (box !== " ")
      ? box
      : change.done
        ? "x"
        : " ";
  return `${open}${mark}${close}${text}${end}`;
}

/**
 * Finishes a to-do. A repeat goes on in a new line above it and leaves the
 * finished one, so that it can never add a second. The block id stays below.
 */
export function finishTodo(
  raw: string,
  today: string = localDay(),
): { next?: string; done: string } {
  const todo = parseTodo(raw, 1);
  const rule = todo && !todo.done ? parseRepeat(todo.repeat) : null;
  if (!todo || !rule) return { done: changeTodoLine(raw, { done: true }) };
  const { day, rule: kept } = nextRepeat(rule, todo.due, today);
  const match = TODO.exec(raw);
  const [words] = splitBlockId(match?.[4] ?? "");
  return {
    next: changeTodoLine(
      `${match?.[1]}${match?.[2]}${match?.[3]}${words}${match?.[5] ?? ""}`,
      { due: day, repeat: repeatText(kept) },
    ),
    done: changeTodoLine(raw, { done: true, repeat: null }),
  };
}

/** Changes a to-do in the lines of its note. */
export function changeTodoAt(
  lines: string[],
  at: number,
  change: TodoChange,
  today?: string,
): void {
  const raw = lines[at] ?? "";
  if (change.undo) {
    const { raw: before, next } = change.undo;
    const [above, start] = lines[at - 1] === next ? [2, at - 1] : [1, at];
    // Only the same to-do can come back, never other text.
    if (finishTodo(before, today).done === raw)
      lines.splice(start, above, before);
    return;
  }
  const { next, done } = change.done
    ? finishTodo(raw, today)
    : { next: undefined, done: raw };
  lines.splice(
    at,
    1,
    ...(next === undefined ? [] : [next]),
    changeTodoLine(done, change),
  );
}

/** Swaps the checkbox and its words for other text. A block id stays. */
export function replaceTodo(raw: string, text: string): string {
  const match = TODO.exec(raw);
  if (!match) return raw;
  const [, id] = splitBlockId(match[4] ?? "");
  return `${(match[1] ?? "").slice(0, -1)}${text}${id && ` ${id}`}${match[5] ?? ""}`;
}

/** Index of the line a to-do is on now: the same text, nearest to before. */
export function findTodoLine(
  lines: readonly string[],
  line: number,
  raw: string,
): number {
  let best = -1;
  for (const [index, text] of lines.entries())
    if (
      text === raw &&
      (best < 0 || Math.abs(index - line + 1) < Math.abs(best - line + 1))
    )
      best = index;
  return best;
}
