import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { showNotice } from "@/components/shell/notice";
import {
  type CalendarItem,
  calendarItems,
  droppedAt,
  type ItemKind,
} from "@/features/calendar/items";
import { useFocus } from "@/features/focus/provider";
import { useJournalEntries } from "@/features/journal/queries";
import { useNoteTodos } from "@/features/note-todos/queries";
import { changeNote } from "@/features/note-views/queries";
import {
  useTaskIssues,
  useTaskProjects,
  useUpdateIssue,
} from "@/features/tasks/queries";
import { issueCategory } from "@/features/tasks/workflow";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";
import { dayOf, instantOfTime } from "../../../shared/calendar";

// The colon keeps the key apart from a folder with this name.
const eventsKey = (vaultId: string) => vaultKeys.notes(vaultId, ":calendar");

/** Everything with a date from one day to another, and how to move it. */
export function useCalendar(
  vaultId: string,
  from: string,
  to: string,
  hidden: ReadonlySet<ItemKind | string>,
) {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: [...eventsKey(vaultId), from, to],
    queryFn: () => copper.calendar.list(vaultId, from, to),
    placeholderData: (previous) => previous,
  });
  const issues = useTaskIssues(vaultId);
  const projects = useTaskProjects(vaultId);
  const todos = useNoteTodos(vaultId);
  const journal = useJournalEntries(vaultId);
  const focus = useFocus();
  const updateIssue = useUpdateIssue(vaultId);
  const blocks = focus?.d.plans;
  const items = useMemo(
    () =>
      calendarItems({
        events: hidden.has("event")
          ? []
          : list.data?.events.filter(({ file }) => !hidden.has(file)),
        issues: hidden.has("issue") ? [] : issues.data,
        todos: hidden.has("todo") ? [] : todos.data,
        blocks: hidden.has("block") ? [] : blocks,
        journal: hidden.has("journal") ? [] : journal.data,
        isDone: (issue) => {
          const category = issueCategory(issue, projects.data ?? []);
          return category === "completed" || category === "canceled";
        },
      }),
    [
      list.data,
      issues.data,
      projects.data,
      todos.data,
      blocks,
      journal.data,
      hidden,
    ],
  );

  /** A first read that still runs would answer with the old events. */
  async function refresh() {
    await queryClient.cancelQueries({ queryKey: eventsKey(vaultId) });
    await queryClient.invalidateQueries({ queryKey: eventsKey(vaultId) });
  }

  /** Runs a change and tells what went wrong. */
  async function change(work: () => Promise<unknown>) {
    try {
      await work();
      await refresh();
      return true;
    } catch (cause) {
      showNotice({ text: `Couldn’t change the calendar: ${messageOf(cause)}` });
      await Promise.all([refresh(), todos.refetch()]);
      return false;
    }
  }

  /** Puts an item on another day or time. */
  async function move(item: CalendarItem, target: string) {
    const next = droppedAt(item, target);
    if (next.start === item.start) return;
    const { kind } = item;
    if (kind === "event") {
      const done = await change(() =>
        copper.calendar.update(
          vaultId,
          item.event,
          { ...item.event, ...next },
          true,
        ),
      );
      if (done && item.event.occurrence)
        showNotice({
          text: "Only this event moved. Open it to change all of them.",
        });
    } else if (kind === "issue")
      await change(() =>
        updateIssue.mutateAsync({
          id: item.issue.id,
          input: { due: dayOf(next.start) },
        }),
      );
    else if (kind === "todo")
      await change(() =>
        changeNote(queryClient, vaultId, item.todo.path, () =>
          copper.noteTodos.change(vaultId, item.todo, {
            due: dayOf(next.start),
          }),
        ),
      );
    else if (kind === "block" && focus)
      focus.save({
        plans: focus.d.plans.map((plan) =>
          plan.id === item.block.id
            ? { ...plan, at: instantOfTime(next.start) }
            : plan,
        ),
      });
  }

  /** Finishes a to-do or an issue, or opens it again. */
  async function finish(item: CalendarItem) {
    if (item.kind === "todo")
      await change(() =>
        changeNote(queryClient, vaultId, item.todo.path, () =>
          copper.noteTodos.change(vaultId, item.todo, { done: !item.done }),
        ),
      );
    if (item.kind === "issue")
      await change(() =>
        updateIssue.mutateAsync({
          id: item.issue.id,
          input: { status: item.done ? "todo" : "done" },
        }),
      );
  }

  return {
    items,
    files: list.data?.files ?? [],
    notes: list.data?.notes ?? [],
    problems: list.data?.problems ?? [],
    pending: list.isPending,
    failed: list.error,
    refresh,
    change,
    move,
    finish,
  };
}
export type Calendar = ReturnType<typeof useCalendar>;
