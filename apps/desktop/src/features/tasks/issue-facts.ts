import { createContext, useContext } from "react";
import { issueCategory } from "@/features/tasks/workflow";
import type {
  CreateIssueInput,
  TaskIssue,
  TaskProject,
} from "@/lib/copper/tasks";

/** What other issues say about one issue. */
export interface IssueFacts {
  finished: boolean;
  children: TaskIssue[];
  doneChildren: number;
  /** Issues it waits for. One without a file no longer blocks. */
  blockers: { id: string; issue?: TaskIssue; open: boolean }[];
  /** Issues that wait for it. */
  blocks: TaskIssue[];
  blocked: boolean;
  /** Can be started now. */
  ready: boolean;
}

export type IssueFactsMap = ReadonlyMap<string, IssueFacts>;

export const isFinishedIssue = (
  issue: Pick<TaskIssue, "project" | "status">,
  projects: TaskProject[],
) => ["completed", "canceled"].includes(issueCategory(issue, projects));

function underParents(issues: readonly TaskIssue[]) {
  const under = new Map<string, TaskIssue[]>();
  for (const issue of issues)
    if (issue.parent)
      under.set(issue.parent, [...(under.get(issue.parent) ?? []), issue]);
  return under;
}

export function issueFacts(
  issues: readonly TaskIssue[],
  projects: TaskProject[],
): IssueFactsMap {
  const byId = new Map(issues.map((issue) => [issue.id, issue]));
  const finished = new Set(
    issues.flatMap((issue) =>
      isFinishedIssue(issue, projects) ? [issue.id] : [],
    ),
  );
  const children = underParents(issues);
  const blocks = new Map<string, TaskIssue[]>();
  for (const issue of issues)
    for (const id of issue.blockedBy ?? [])
      blocks.set(id, [...(blocks.get(id) ?? []), issue]);
  return new Map(
    issues.map((issue) => {
      const own = children.get(issue.id) ?? [];
      const blockers = (issue.blockedBy ?? []).map((id) => ({
        id,
        issue: byId.get(id),
        open: byId.has(id) && !finished.has(id),
      }));
      const done = finished.has(issue.id);
      const blocked = !done && blockers.some(({ open }) => open);
      return [
        issue.id,
        {
          finished: done,
          children: own,
          doneChildren: own.filter(({ id }) => finished.has(id)).length,
          blockers,
          blocks: blocks.get(issue.id) ?? [],
          blocked,
          ready:
            !done &&
            !blocked &&
            issue.status !== "backlog" &&
            issue.status !== "in_review" &&
            !issue.claimedBy &&
            !issue.waiting,
        },
      ];
    }),
  );
}

export interface NestedIssue {
  issue: TaskIssue;
  depth: number;
}

/**
 * Puts sub-issues below their parent when it is in the same list. The order of
 * the list stays. A loop from another program is shown without nesting.
 */
export function nestIssues(
  issues: readonly TaskIssue[],
  folded: ReadonlySet<string> = new Set(),
): NestedIssue[] {
  const ids = new Set(issues.map(({ id }) => id));
  const under = underParents(issues);
  const seen = new Set<string>();
  const result: NestedIssue[] = [];
  const add = (issue: TaskIssue, depth: number, shown: boolean) => {
    if (seen.has(issue.id)) return;
    seen.add(issue.id);
    if (shown) result.push({ issue, depth });
    for (const child of under.get(issue.id) ?? [])
      add(child, depth + 1, shown && !folded.has(issue.id));
  };
  for (const issue of issues)
    if (!issue.parent || !ids.has(issue.parent)) add(issue, 0, true);
  for (const issue of issues) add(issue, 0, true);
  return result;
}

/** What the views of issues share, so that it need not go through each of them. */
export interface TaskContext {
  vaultId: string;
  today: string;
  issues: TaskIssue[];
  projects: TaskProject[];
  facts: IssueFactsMap;
  folded: ReadonlySet<string>;
  toggleFold: (id: string) => void;
  open: (id: string) => void;
  create: (input: CreateIssueInput) => Promise<TaskIssue>;
}

const Context = createContext<TaskContext | null>(null);
export const TaskContextProvider = Context.Provider;
export const useTaskContext = () => useContext(Context);
