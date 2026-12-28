import { useQuery } from "@tanstack/react-query";
import { PRIORITY_LABELS } from "@/features/tasks/constants";
import {
  formatTaskDate,
  formatTaskTimestamp,
} from "@/features/tasks/task-selectors";
import { statusLabel } from "@/features/tasks/workflow";
import { copper } from "@/lib/copper";
import type {
  IssueChange,
  IssuePriority,
  TaskIssue,
  TaskProject,
} from "@/lib/copper/tasks";

const SHOWN = 20;

const NAMES: Record<string, string> = {
  title: "the title",
  status: "the status",
  priority: "the priority",
  project: "the project",
  labels: "the labels",
  due: "the due date",
  planned: "the plan",
  parent: "the parent",
  blockedBy: "the blockers",
  repeat: "the repeat",
  estimate: "the estimate",
};

function valueText(
  field: string,
  value: unknown,
  projects: TaskProject[],
  project?: TaskProject,
): string {
  if (value == null || value === "") return "none";
  if (Array.isArray(value)) return value.join(", ") || "none";
  const text = String(value);
  switch (field) {
    case "status":
      return statusLabel(text, project);
    case "priority":
      return PRIORITY_LABELS[text as IssuePriority] ?? text;
    case "project":
      return projects.find(({ id }) => id === text)?.title ?? text;
    case "due":
    case "planned":
      return formatTaskDate(text) || text;
    case "estimate":
      return `${text} min`;
    default:
      return text;
  }
}

/** One change as a sentence without its subject. */
export function changeText(
  { field, from, to }: IssueChange,
  projects: TaskProject[],
  project?: TaskProject,
): string {
  if (field === "created") return "created the issue";
  if (field === "question") return "asked you a question";
  if (field === "review") return "handed the work over for a check";
  if (field === "claimedBy") return to ? "claimed the issue" : "released it";
  const show = (value: unknown) => valueText(field, value, projects, project);
  return `changed ${NAMES[field] ?? field} from ${show(from)} to ${show(to)}`;
}

export function IssueActivity({
  vaultId,
  issue,
  projects,
}: {
  vaultId: string;
  issue: TaskIssue;
  projects: TaskProject[];
}) {
  const { data, isError } = useQuery({
    // A change of the issue brings a new time, and so the new history.
    queryKey: ["vault", vaultId, "tasks", "activity", issue.id, issue.updated],
    queryFn: () => copper.tasks.issueActivity(vaultId, issue.id),
    placeholderData: (before) => before,
  });
  const changes = [...(data ?? [])].reverse().slice(0, SHOWN);
  const project = projects.find(({ id }) => id === issue.project);
  if (!isError && !changes.length) return null;
  return (
    <section className="copper-issue-activity" aria-label="Activity">
      <h2>Activity</h2>
      {isError ? (
        <p>The history could not be read.</p>
      ) : (
        <ol>
          {changes.map((change) => (
            <li key={`${change.at}:${change.field}`}>
              <span>
                <b>{change.by ?? "You"}</b>{" "}
                {changeText(change, projects, project)}
              </span>
              <time dateTime={change.at}>{formatTaskTimestamp(change.at)}</time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
