import type { DiskRevision } from "@/lib/copper/files";
import { copperInvoke } from "@/lib/copper/invoke";
import type { TaskIssue } from "@/lib/copper/tasks";
import type { NoteTodo, TodoChange } from "../../../shared/note-todos";

export interface NoteTodoItem extends NoteTodo {
  path: string;
  /** Title of the note. */
  title: string;
}

export function list(vaultId: string): Promise<NoteTodoItem[]> {
  return copperInvoke<NoteTodoItem[]>("list_note_todos", { vaultId });
}

const place = ({ path, line, raw }: NoteTodoItem) => ({ path, line, raw });

export function change(
  vaultId: string,
  todo: NoteTodoItem,
  change: TodoChange,
): Promise<[string, DiskRevision]> {
  return copperInvoke<[string, DiskRevision]>("change_note_todo", {
    vaultId,
    ...place(todo),
    change,
  });
}

export function toIssue(
  vaultId: string,
  todo: NoteTodoItem,
): Promise<{ issue: TaskIssue; note: [string, DiskRevision] }> {
  return copperInvoke("note_todo_to_issue", { vaultId, ...place(todo) });
}
