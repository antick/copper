import { openIndex } from "../index/db";
import { TYPE_PROJECT } from "./constants";
import type { TaskIssue, TaskWorkflowColumn, WorkflowCategory } from "./types";
import { DEFAULT_WORKFLOW, parseWorkflow } from "./workflow";

type Placed = Pick<TaskIssue, "status" | "project">;

/** Tells the kind of a status. It reads each project once, for many issues. */
export function statusReader(dbPath: string) {
  const workflows = new Map<string, ReturnType<typeof parseWorkflow>>();
  const workflowOf = (project: string) => {
    const known = workflows.get(project);
    if (known) return known;
    const db = openIndex(dbPath);
    try {
      const row = db
        .prepare(
          `SELECT f.frontmatter_json AS json FROM tasks t JOIN files f ON f.path = t.path
           WHERE t.kind = ? AND t.id = ?`,
        )
        .get(TYPE_PROJECT, project) as { json: string | null } | undefined;
      const values = JSON.parse(row?.json || "{}") as Record<string, unknown>;
      const workflow = parseWorkflow(project, values.workflow);
      workflows.set(project, workflow);
      return workflow;
    } finally {
      db.close();
    }
  };
  /** The kind of a status in the project of the issue. */
  const category = ({
    status,
    project,
  }: Placed): WorkflowCategory | "backlog" | undefined => {
    if (status === "backlog") return "backlog";
    const own = project
      ? workflowOf(project).find(({ id }) => id === status)
      : undefined;
    return (own ?? DEFAULT_WORKFLOW.find(({ id }) => id === status))?.category;
  };
  const finished = (issue: Placed, only?: "completed") => {
    const kind = category(issue);
    return kind === "completed" || (!only && kind === "canceled");
  };
  const columnsOf = ({ project }: Placed) =>
    project ? workflowOf(project) : [];
  return { category, finished, columnsOf };
}

/** A usual status, or one like it when the project hides its column. */
export function visibleStatus(
  dbPath: string,
  issue: Placed,
  status: string,
  /** For a change of the columns that is not in the index yet. */
  columns: readonly TaskWorkflowColumn[] = statusReader(dbPath).columnsOf(
    issue,
  ),
): string {
  const usual = columns.find(({ id }) => id === status);
  if (!usual?.hidden) return status;
  const alike = columns.filter(
    ({ id, category, hidden }) =>
      !hidden &&
      category === usual.category &&
      // Work that goes on is not work for a check.
      id !== "in_review",
  );
  const stays = alike.some(({ id }) => id === issue.status);
  return stays ? issue.status : (alike[0]?.id ?? status);
}

export const statusCategory = (dbPath: string, issue: Placed) =>
  statusReader(dbPath).category(issue);

export const isFinished = (
  dbPath: string,
  issue: Placed,
  only?: "completed",
): boolean => statusReader(dbPath).finished(issue, only);
