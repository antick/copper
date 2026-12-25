import type { NoteTodoItem } from "@/lib/copper/note-todos";
import { localDay } from "../../../shared/local-day";
import { TODO_PRIORITIES } from "../../../shared/note-todos";

export const TODO_VIEWS = ["today", "upcoming", "all", "done"] as const;
export type TodoView = (typeof TODO_VIEWS)[number];

export interface TodoGroup {
  id: string;
  label: string;
  todos: NoteTodoItem[];
  /** Its to-dos are past their date. */
  overdue?: boolean;
}

const rank = ({ priority }: NoteTodoItem) =>
  priority ? TODO_PRIORITIES.indexOf(priority) : TODO_PRIORITIES.length;
const byUrgency = (a: NoteTodoItem, b: NoteTodoItem) =>
  (a.due ?? "9999").localeCompare(b.due ?? "9999") || rank(a) - rank(b);

export function dayLabel(day: string, today: string): string {
  const [year = 0, month = 1, date = 1] = today.split("-").map(Number);
  if (day === today) return "Today";
  if (day === localDay(new Date(year, month - 1, date + 1))) return "Tomorrow";
  const within =
    day > today && day < localDay(new Date(year, month - 1, date + 7));
  const [y = 0, m = 1, d = 1] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(
    undefined,
    within
      ? { weekday: "long" }
      : {
          month: "short",
          day: "numeric",
          ...(y === year ? {} : { year: "numeric" }),
        },
  );
}

export function filterTodos(todos: readonly NoteTodoItem[], query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return todos.filter(({ text, title }) => {
    const all = `${text} ${title}`.toLowerCase();
    return words.every((word) => all.includes(word));
  });
}

/** The to-dos a view shows, in groups. */
export function groupTodos(
  todos: readonly NoteTodoItem[],
  view: TodoView,
  today: string,
): TodoGroup[] {
  const open = todos.filter((todo) => !todo.done);
  if (view === "today") {
    return [
      {
        id: "overdue",
        label: "Overdue",
        overdue: true,
        todos: open
          .filter(({ due }) => due !== null && due < today)
          .sort(byUrgency),
      },
      {
        id: "today",
        label: "Today",
        todos: open.filter(({ due }) => due === today).sort(byUrgency),
      },
    ].filter((group) => group.todos.length > 0);
  }
  const groups = new Map<string, TodoGroup>();
  const add = (id: string, label: string, todo: NoteTodoItem) => {
    const group = groups.get(id);
    if (group) group.todos.push(todo);
    else groups.set(id, { id, label, todos: [todo] });
  };
  if (view === "upcoming") {
    for (const todo of open
      .filter(({ due }) => due !== null && due > today)
      .sort(byUrgency))
      if (todo.due) add(todo.due, dayLabel(todo.due, today), todo);
    return [...groups.values()];
  }
  for (const todo of view === "done" ? todos.filter(({ done }) => done) : open)
    add(todo.path, todo.title, todo);
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}
