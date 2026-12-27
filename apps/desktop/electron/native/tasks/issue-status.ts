import { openIndex } from "../index/db";
import { TYPE_PROJECT } from "./constants";
import type { TaskIssue, WorkflowCategory } from "./types";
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
  return { category, finished };
}

export const statusCategory = (dbPath: string, issue: Placed) =>
  statusReader(dbPath).category(issue);

export const isFinished = (
  dbPath: string,
  issue: Placed,
  only?: "completed",
): boolean => statusReader(dbPath).finished(issue, only);
