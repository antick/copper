import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  Check,
  FileText,
  MoreHorizontal,
  Search,
  SquareKanban,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { inlineMarkdown } from "@/features/editor/extensions/inline-markdown";
import { requestNoteLine } from "@/features/editor/note-heading-requests";
import { useLocalDay } from "@/features/journal/use-local-day";
import { useNoteTodos } from "@/features/note-todos/queries";
import {
  dayLabel,
  filterTodos,
  groupTodos,
  TODO_VIEWS,
  type TodoView,
} from "@/features/note-todos/todo-groups";
import { changeNote } from "@/features/note-views/queries";
import { TaskPriorityIcon } from "@/features/tasks/task-ui";
import { copper } from "@/lib/copper";
import type { NoteTodoItem } from "@/lib/copper/note-todos";
import { localDay } from "../../../shared/local-day";
import {
  changeTodoLine,
  TODO_PRIORITIES,
  type TodoChange,
} from "../../../shared/note-todos";
import "./todos.css";

const VIEW_LABELS: Record<TodoView, string> = {
  today: "Today",
  upcoming: "Upcoming",
  all: "All",
  done: "Done",
};
const EMPTY: Record<TodoView, string> = {
  today: "Nothing is due today.",
  upcoming: "Nothing is due later.",
  all: "No open to-dos. Write “- [ ]” in a note to add one.",
  done: "Nothing is done yet.",
};
/** Keeps very long lists quick. */
const PAGE = 200;

const messageOf = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

/** The checkboxes of every note, by due date or by note. */
export function TodosPane({
  vaultId,
  onOpen,
  onOpenIssue,
}: {
  vaultId: string;
  onOpen: (path: string) => void;
  onOpenIssue?: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const today = localDay(useLocalDay());
  const query = useNoteTodos(vaultId);
  const [picked, setPicked] = useState<TodoView>();
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const todos = useMemo(
    () => filterTodos(query.data ?? [], filter),
    [query.data, filter],
  );
  const groups = useMemo(
    () =>
      Object.fromEntries(
        TODO_VIEWS.map((view) => [view, groupTodos(todos, view, today)]),
      ) as Record<TodoView, ReturnType<typeof groupTodos>>,
    [todos, today],
  );
  const countOf = (view: TodoView) =>
    groups[view].reduce((sum, group) => sum + group.todos.length, 0);
  // Without any dates, Today would always be empty.
  const view =
    picked ?? ((query.data ?? []).some((todo) => todo.due) ? "today" : "all");

  async function change(todo: NoteTodoItem, next: TodoChange) {
    await changeNote(queryClient, vaultId, todo.path, () =>
      copper.noteTodos.change(vaultId, todo, next),
    );
    return { ...todo, raw: changeTodoLine(todo.raw, next) };
  }

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (cause) {
      showNotice({ text: `Couldn’t change the to-do: ${messageOf(cause)}` });
      // The list may be behind the note.
      void query.refetch();
    } finally {
      setBusy(false);
    }
  }

  const toggle = (todo: NoteTodoItem) =>
    run(async () => {
      const changed = await change(todo, { done: !todo.done });
      showNotice({
        text: todo.done ? "To-do reopened." : "To-do done.",
        action: {
          label: "Undo",
          run: () =>
            void run(async () => {
              await change(changed, { done: todo.done });
            }),
        },
      });
    });

  const reschedule = (items: readonly NoteTodoItem[]) =>
    run(async () => {
      const changed: { todo: NoteTodoItem; due: string | null }[] = [];
      // One at a time, because several can be in one note.
      for (const todo of items)
        changed.push({
          todo: await change(todo, { due: today }),
          due: todo.due,
        });
      showNotice({
        text: `Moved ${items.length} ${items.length === 1 ? "to-do" : "to-dos"} to today.`,
        action: {
          label: "Undo",
          run: () =>
            void run(async () => {
              for (const { todo, due } of changed) await change(todo, { due });
            }),
        },
      });
    });

  const makeIssue = (todo: NoteTodoItem) =>
    run(async () => {
      let id = "";
      await changeNote(queryClient, vaultId, todo.path, async () => {
        const { issue, note } = await copper.noteTodos.toIssue(vaultId, todo);
        id = issue.id;
        return note;
      });
      await queryClient.invalidateQueries({
        queryKey: ["vault", vaultId, "tasks"],
      });
      showNotice({
        text: `${id} created. The note now links to it.`,
        ...(onOpenIssue
          ? { action: { label: "Open", run: () => onOpenIssue(id) } }
          : {}),
      });
    });

  function open(todo: NoteTodoItem) {
    requestNoteLine(vaultId, todo.path, { line: todo.line, raw: todo.raw });
    onOpen(todo.path);
  }

  let left = limit;
  return (
    <section className="copper-todos" aria-label="To-dos">
      <header className="copper-todos-header">
        <h2>To-dos</h2>
        <label className="copper-todos-filter">
          <Search size={14} strokeWidth={1.75} aria-hidden />
          <input
            value={filter}
            aria-label="Filter to-dos"
            placeholder="Filter"
            onChange={(event) => {
              setFilter(event.target.value);
              setLimit(PAGE);
            }}
          />
        </label>
        <fieldset className="copper-view-switch" aria-label="Show">
          {TODO_VIEWS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => {
                setPicked(id);
                setLimit(PAGE);
              }}
            >
              {VIEW_LABELS[id]}
              {id !== "done" && countOf(id) ? <span>{countOf(id)}</span> : null}
            </button>
          ))}
        </fieldset>
      </header>
      <div className="copper-todos-scroll" aria-busy={busy}>
        {query.isPending ? (
          <p className="copper-empty" role="status">
            Loading to-dos…
          </p>
        ) : query.isError ? (
          <p className="copper-empty" role="alert">
            Couldn’t load the to-dos: {messageOf(query.error)}
          </p>
        ) : groups[view].length === 0 ? (
          <p className="copper-empty">
            {filter.trim() ? "No to-dos match the filter." : EMPTY[view]}
          </p>
        ) : null}
        {groups[view].map((group) => {
          const shown = group.todos.slice(0, Math.max(0, left));
          left -= shown.length;
          if (shown.length === 0) return null;
          return (
            <section key={group.id} aria-label={group.label}>
              <div className="copper-todos-group">
                <h3 data-overdue={group.overdue}>{group.label}</h3>
                <span>{group.todos.length}</span>
                {group.overdue ? (
                  <button
                    type="button"
                    className="copper-text-button"
                    disabled={busy}
                    onClick={() => void reschedule(group.todos)}
                  >
                    Move to today
                  </button>
                ) : null}
              </div>
              <ul>
                {shown.map((todo) => (
                  <TodoRow
                    key={`${todo.path}:${todo.line}`}
                    todo={todo}
                    today={today}
                    showNote={view === "today" || view === "upcoming"}
                    onToggle={() => void toggle(todo)}
                    onOpen={() => open(todo)}
                    onIssue={() => void makeIssue(todo)}
                    onChange={(next) =>
                      void run(async () => {
                        await change(todo, next);
                      })
                    }
                  />
                ))}
              </ul>
            </section>
          );
        })}
        {countOf(view) > limit ? (
          <button
            type="button"
            className="copper-text-button"
            onClick={() => setLimit(limit + PAGE)}
          >
            Show more ({countOf(view) - limit} left)
          </button>
        ) : null}
      </div>
    </section>
  );
}

function TodoText({ text }: { text: string }) {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => host.current?.replaceChildren(inlineMarkdown(text)), [text]);
  return <span ref={host}>{text}</span>;
}

/**
 * A day from the calendar is saved at once. Typing makes half dates on the
 * way, which are empty or in the year 2, so a typed date waits for Enter or
 * for the focus to leave.
 */
function DueDate({
  todo: { text, due, done },
  today,
  onChange,
}: {
  todo: NoteTodoItem;
  today: string;
  onChange: (due: string | null) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (field.current) field.current.value = due ?? "";
  }, [due]);

  function save(input: HTMLInputElement) {
    setTyping(false);
    const next = input.value || null;
    if (next === due) return;
    // A part is missing, or the year is not all there yet.
    if (input.validity.badInput || (next && next < "1000")) {
      input.value = due ?? "";
      return;
    }
    onChange(next);
  }

  return (
    <span
      className="copper-todo-due"
      data-set={Boolean(due)}
      data-overdue={!done && due !== null && due < today}
      data-typing={typing || undefined}
    >
      <CalendarDays size={13} strokeWidth={1.75} aria-hidden />
      <span aria-hidden>{due ? dayLabel(due, today) : "Set date"}</span>
      <input
        ref={field}
        type="date"
        aria-label={`Due date of ${text}`}
        defaultValue={due ?? ""}
        onClick={() => field.current?.showPicker?.()}
        onKeyDown={(event) => {
          if (event.key === "Enter") save(event.currentTarget);
          else if (event.key === "Escape") {
            event.currentTarget.value = due ?? "";
            setTyping(false);
          } else if (
            /^(?:\d|Backspace|Delete|Arrow(?:Up|Down))$/.test(event.key)
          )
            setTyping(true);
        }}
        onChange={(event) => {
          if (!typing) save(event.currentTarget);
        }}
        onBlur={(event) => {
          if (typing) save(event.currentTarget);
        }}
      />
    </span>
  );
}

function TodoRow({
  todo,
  today,
  showNote,
  onToggle,
  onOpen,
  onIssue,
  onChange,
}: {
  todo: NoteTodoItem;
  today: string;
  showNote: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onIssue: () => void;
  onChange: (change: TodoChange) => void;
}) {
  return (
    <li className="copper-todo" data-done={todo.done}>
      <input
        type="checkbox"
        checked={todo.done}
        aria-label={todo.text}
        onChange={onToggle}
      />
      <button type="button" className="copper-todo-open" onClick={onOpen}>
        <TodoText text={todo.text} />
        {showNote ? (
          <span className="copper-todo-note">
            <FileText size={12} strokeWidth={1.75} aria-hidden />
            {todo.title}
          </span>
        ) : null}
      </button>
      {todo.priority ? (
        <span
          className="copper-todo-priority"
          title={`${todo.priority} priority`}
        >
          <TaskPriorityIcon value={todo.priority} />
          <span className="sr-only">{todo.priority} priority</span>
        </span>
      ) : null}
      <DueDate
        todo={todo}
        today={today}
        onChange={(due) => onChange({ due })}
      />
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className="copper-todo-more"
            aria-label={`Actions for ${todo.text}`}
          >
            <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="copper-menu" align="end">
            <DropdownMenu.Item
              className="copper-menu-item copper-menu-item-with-icon"
              onSelect={onOpen}
            >
              <FileText size={14} strokeWidth={1.75} /> Open in note
            </DropdownMenu.Item>
            <DropdownMenu.Item
              className="copper-menu-item copper-menu-item-with-icon"
              onSelect={onIssue}
            >
              <SquareKanban size={14} strokeWidth={1.75} /> Turn into issue
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="copper-menu-separator" />
            <DropdownMenu.Label className="copper-menu-label">
              Priority
            </DropdownMenu.Label>
            {[...TODO_PRIORITIES, null].map((value) => (
              <DropdownMenu.CheckboxItem
                key={value ?? "none"}
                className="copper-menu-item copper-menu-item-with-icon"
                checked={todo.priority === value}
                onCheckedChange={() => onChange({ priority: value })}
              >
                <TaskPriorityIcon value={value ?? "none"} />
                {value ? value[0].toUpperCase() + value.slice(1) : "None"}
                <DropdownMenu.ItemIndicator className="copper-menu-hint">
                  <Check size={13} aria-hidden />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.CheckboxItem>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </li>
  );
}
