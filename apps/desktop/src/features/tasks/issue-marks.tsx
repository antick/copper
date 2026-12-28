import { Ban, Bot, CalendarClock, ChevronDown, Repeat } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { useTaskContext } from "@/features/tasks/issue-facts";
import { formatTaskDate } from "@/features/tasks/task-selectors";
import type { TaskIssue } from "@/lib/copper/tasks";
import { daysBetween, parseRepeat } from "../../../shared/repeat";

const icon = { size: 12, strokeWidth: 2, "aria-hidden": true } as const;

/** Small signs beside a title: sub-issues, blocked, repeat and who has it. */
export function IssueMarks({ issue }: { issue: TaskIssue }) {
  const context = useTaskContext();
  const facts = context?.facts.get(issue.id);
  const open = facts?.blockers.filter((blocker) => blocker.open) ?? [];
  const waits = `Waits for ${open.map(({ id }) => id).join(", ")}`;
  return (
    <>
      {facts?.children.length ? (
        <span
          className="copper-issue-mark"
          data-kind="children"
          title={`${facts.doneChildren} of ${facts.children.length} sub-issues done`}
        >
          {facts.doneChildren}/{facts.children.length}
          <span className="sr-only"> sub-issues done</span>
        </span>
      ) : null}
      {facts?.blocked ? (
        <span className="copper-issue-mark" data-kind="blocked" title={waits}>
          <Ban {...icon} />
          <span className="sr-only">Blocked. {waits}</span>
        </span>
      ) : null}
      {issue.waiting ? (
        <span className="copper-issue-mark" data-kind="waiting">
          {issue.waiting.kind === "question" ? "Question" : "Check"}
        </span>
      ) : null}
      {issue.claimedBy ? (
        <span
          className="copper-issue-mark"
          title={`${issue.claimedBy} works on it`}
        >
          <Bot {...icon} />
          <span className="sr-only">{issue.claimedBy} works on it</span>
        </span>
      ) : null}
      {parseRepeat(issue.repeat) ? (
        <span className="copper-issue-mark" title={`Repeats ${issue.repeat}`}>
          <Repeat {...icon} />
          <span className="sr-only">Repeats {issue.repeat}</span>
        </span>
      ) : null}
    </>
  );
}

export function IssueFold({ issue }: { issue: TaskIssue }) {
  const context = useTaskContext();
  if (!context?.facts.get(issue.id)?.children.length) return null;
  const folded = context.folded.has(issue.id);
  return (
    <Tooltip content={folded ? "Show sub-issues" : "Hide sub-issues"}>
      <button
        type="button"
        className="copper-issue-fold"
        aria-expanded={!folded}
        aria-label={`Sub-issues of ${issue.id}`}
        onClick={(event) => {
          event.stopPropagation();
          context.toggleFold(issue.id);
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <ChevronDown size={13} aria-hidden />
      </button>
    </Tooltip>
  );
}

/** "Sat" for the last days and a date for an earlier one. */
const shortDay = (day: string, today: string) =>
  daysBetween(day, today) < 7
    ? new Date(`${day}T00:00:00`).toLocaleDateString("en", { weekday: "short" })
    : formatTaskDate(day);

/** A plan that was missed counts as today and says which day it was. */
export function PlannedDay({ issue }: { issue: TaskIssue }) {
  const context = useTaskContext();
  const { planned } = issue;
  if (!planned) return null;
  const today = context?.today ?? "";
  const missed =
    planned < today && context?.facts.get(issue.id)?.finished === false;
  return (
    <span className="copper-task-property">
      <CalendarClock size={13} aria-hidden />
      {missed ? (
        <span>
          Today <small>was {shortDay(planned, today)}</small>
        </span>
      ) : planned === today ? (
        "Today"
      ) : (
        formatTaskDate(planned)
      )}
    </span>
  );
}
