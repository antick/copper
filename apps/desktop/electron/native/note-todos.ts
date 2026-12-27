import path from "node:path";
import { wikiNamer } from "../../shared/link-namer";
import {
  changeTodoAt,
  findTodoLine,
  type NoteTodo,
  parseTodo,
  replaceTodo,
  type TodoChange,
} from "../../shared/note-todos";
import { parseRepeat } from "../../shared/repeat";
import { linkTarget, relativePath } from "../../shared/vault-links";
import { CopperError } from "./errors";
import type { DiskRevision } from "./files/revision";
import { readFile, saveFile } from "./files/service";
import { openIndex } from "./index/db";
import { assertUnlocked } from "./locks";
import { linkableNotes } from "./note-links";
import { resolveInVault } from "./path";
import { createIssue } from "./tasks/service";
import type { TaskIssue } from "./tasks/types";
import { visibleFolders, visibleNotes } from "./visible-notes";

export interface NoteTodoItem extends NoteTodo {
  path: string;
  title: string;
}

/** The to-dos of all notes, in the order of the notes and their lines. */
export function listNoteTodos(
  dbPath: string,
  hidden: readonly string[] = [],
): NoteTodoItem[] {
  const db = openIndex(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT t.path, f.title, t.line, t.raw FROM note_todos t
         JOIN files f ON f.path = t.path
         WHERE ${visibleNotes("t.path")} AND t.path NOT LIKE 'Archive/%'${visibleFolders(hidden, "t.path")}
         ORDER BY t.path, t.line`,
      )
      .all() as { path: string; title: string; line: number; raw: string }[];
    return rows.flatMap(({ path: notePath, title, line, raw }) => {
      const todo = parseTodo(raw, line);
      return todo ? [{ path: notePath, title, ...todo }] : [];
    });
  } finally {
    db.close();
  }
}

export interface TodoPlace {
  path: string;
  line: number;
  raw: string;
}

function editLine(
  root: string,
  place: TodoPlace,
  change: (lines: string[], at: number) => void,
): [string, DiskRevision] {
  const [contents, revision] = readFile(root, place.path);
  const lines = contents.split("\n");
  const at = findTodoLine(lines, place.line, place.raw);
  if (at < 0 || !parseTodo(place.raw, place.line))
    throw CopperError.invalid(
      "This to-do changed in its note. Open the note to see it.",
    );
  change(lines, at);
  const next = lines.join("\n");
  if (next === contents) return [contents, revision];
  return [next, saveFile(root, place.path, next, revision.hash)];
}

/** Changes the one line a to-do is on. Nothing is written if it is gone. */
export function changeNoteTodo(
  root: string,
  place: TodoPlace,
  change: TodoChange,
): [string, DiskRevision] {
  return editLine(root, place, (lines, at) => changeTodoAt(lines, at, change));
}

/**
 * Turns a to-do into an issue. A link to the issue takes the place of the
 * checkbox, so the same work is not listed twice.
 */
export function todoToIssue(
  root: string,
  dbPath: string,
  place: TodoPlace,
  issueIdPrefix?: string,
): { issue: TaskIssue; note: [string, DiskRevision] } {
  const todo = parseTodo(place.raw, place.line);
  assertUnlocked(resolveInVault(root, place.path));
  // Find the line first, so a to-do that is gone never leaves an issue.
  editLine(root, place, () => {});
  if (!todo) throw CopperError.invalid("This line is not a to-do");
  const name = wikiNamer(linkableNotes(dbPath))(place.path);
  const label = path.posix.parse(place.path).name;
  const issue = createIssue(
    root,
    dbPath,
    {
      title: todo.text,
      due: todo.due,
      ...(todo.priority ? { priority: todo.priority } : {}),
      ...(parseRepeat(todo.repeat) ? { repeat: todo.repeat } : {}),
      labels: [...new Set(todo.tags)],
      body: name
        ? `From [[${name}]]`
        : `From [${label}](/${linkTarget(place.path)})`,
    },
    issueIdPrefix,
  );
  const link = `[${issue.id}](${linkTarget(relativePath(place.path, issue.path))})`;
  try {
    return {
      issue,
      note: editLine(root, place, (lines, at) => {
        lines[at] = replaceTodo(place.raw, `${todo.text} (${link})`);
      }),
    };
  } catch (error) {
    throw CopperError.io(
      `${issue.id} was created, but the note still has the to-do: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
