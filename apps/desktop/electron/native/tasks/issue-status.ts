import { openIndex } from "../index/db";
import { TYPE_PROJECT } from "./constants";
import type { TaskIssue, WorkflowCategory } from "./types";
import { DEFAULT_WORKFLOW, parseWorkflow } from "./workflow";

/** The kind of a status in the project of the issue. */
export function statusCategory(
  dbPath: string,
  { status, project }: Pick<TaskIssue, "status" | "project">,
): WorkflowCategory | "backlog" | undefined {
  if (status === "backlog") return "backlog";
  const known = DEFAULT_WORKFLOW.find(({ id }) => id === status);
  if (!project) return known?.category;
  const db = openIndex(dbPath);
  try {
    const row = db
      .prepare(
        `SELECT f.frontmatter_json AS json FROM tasks t JOIN files f ON f.path = t.path
         WHERE t.kind = ? AND t.id = ?`,
      )
      .get(TYPE_PROJECT, project) as { json: string | null } | undefined;
    const values = JSON.parse(row?.json || "{}") as Record<string, unknown>;
    return (
      parseWorkflow(project, values.workflow).find(({ id }) => id === status) ??
      known
    )?.category;
  } finally {
    db.close();
  }
}

export function isFinished(
  dbPath: string,
  issue: Pick<TaskIssue, "status" | "project">,
  only?: "completed",
): boolean {
  const category = statusCategory(dbPath, issue);
  return category === "completed" || (!only && category === "canceled");
}
