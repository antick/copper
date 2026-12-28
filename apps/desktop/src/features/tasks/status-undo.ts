import { showNotice } from "@/components/shell/notice";
import { STATUS_LABELS } from "@/features/tasks/constants";
import { formatTaskDate } from "@/features/tasks/task-selectors";
import type { TaskIssue, UpdateIssueInput } from "@/lib/copper/tasks";

/**
 * Remembers where issues are before a change. The result offers to undo a new
 * status, which also puts each issue back in its place in the column.
 */
export function rememberStatus(
  issues: readonly TaskIssue[],
  ids: readonly string[],
  restore: (id: string, input: UpdateIssueInput) => Promise<unknown>,
) {
  const before = issues.flatMap(({ id, status, rank, project }) =>
    ids.includes(id) ? [{ id, status, rank, project }] : [],
  );
  return (
    input: UpdateIssueInput,
    failed: readonly string[] = [],
    next?: TaskIssue["next"],
  ) => {
    const { status } = input;
    const changed = before.filter(
      (issue) =>
        status !== undefined &&
        issue.status !== status &&
        !failed.includes(issue.id),
    );
    if (!status || !changed.length) return;
    const label =
      (STATUS_LABELS as Record<string, string>)[status] ??
      status.replaceAll("_", " ");
    showNotice({
      text: `${changed.length === 1 ? changed[0].id : `${changed.length} issues`} moved to ${label}.${
        next
          ? ` ${next.id} is next${next.due ? `, due ${formatTaskDate(next.due)}` : ""}.`
          : ""
      }`,
      action: {
        label: "Undo",
        run: () =>
          void Promise.allSettled(
            changed.map(({ id, status: previous, rank, project }) =>
              restore(id, {
                status: previous,
                rank,
                undo: true,
                // A move to another project can change the status with it.
                ...(input.project === undefined ? {} : { project }),
              }),
            ),
          ).then((results) => {
            const missed = results.filter(
              ({ status: outcome }) => outcome === "rejected",
            ).length;
            if (missed)
              showNotice({
                text: `Couldn’t undo the change for ${missed} ${missed === 1 ? "issue" : "issues"}.`,
              });
          }),
      },
    });
  };
}
