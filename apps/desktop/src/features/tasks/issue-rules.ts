import { PRIORITY_LABELS } from "@/features/tasks/constants";
import type { IssueFactsMap } from "@/features/tasks/issue-facts";
import type { IssueRules } from "@/lib/copper/task-settings";
import type { TaskIssue, TaskProject } from "@/lib/copper/tasks";
import { addDays } from "../../../shared/repeat";

export const DUE_LABELS = {
  overdue: "Overdue",
  today: "Today or before",
  week: "In 7 days",
  fortnight: "In 14 days",
  none: "No due date",
} as const;
export const PLANNED_LABELS = {
  today: "Today or before",
  week: "In 7 days",
  none: "Not planned",
} as const;

const AHEAD = { today: 0, week: 7, fortnight: 14 } as const;

function dayFits(
  day: string | null | undefined,
  rule: IssueRules["due"] | IssueRules["planned"],
  today: string,
) {
  if (!rule) return true;
  if (rule === "none") return !day;
  if (!day) return false;
  if (rule === "overdue") return day < today;
  return day <= addDays(today, AHEAD[rule]);
}

export function matchesRules(
  issue: TaskIssue,
  rules: IssueRules,
  facts: IssueFactsMap,
  today: string,
): boolean {
  const { ready, priorities, labels, projects, due, planned } = rules;
  const own = facts.get(issue.id);
  // Finished work is not late, and nobody plans it anymore.
  if (own?.finished && (due === "overdue" || planned === "today")) return false;
  return (
    (!ready || own?.ready === true) &&
    (!priorities || priorities.includes(issue.priority)) &&
    (!labels || labels.some((label) => issue.labels.includes(label))) &&
    (!projects || projects.includes(issue.project ?? "")) &&
    dayFits(issue.due, due, today) &&
    dayFits(issue.planned, planned, today)
  );
}

export const hasRules = (rules: IssueRules) => Object.keys(rules).length > 0;

/** Each rule in words, with the rules that are left without it. */
export function ruleChips(rules: IssueRules, projects: readonly TaskProject[]) {
  const without = (key: keyof IssueRules) => {
    const { [key]: _removed, ...rest } = rules;
    return rest;
  };
  const chips: { key: keyof IssueRules; name: string; value: string }[] = [];
  if (rules.priorities)
    chips.push({
      key: "priorities",
      name: "Priority",
      value: rules.priorities.map((item) => PRIORITY_LABELS[item]).join(", "),
    });
  if (rules.labels)
    chips.push({
      key: "labels",
      name: "Label",
      value: rules.labels.join(", "),
    });
  if (rules.projects)
    chips.push({
      key: "projects",
      name: "Project",
      value: rules.projects
        .map((id) =>
          id
            ? (projects.find((project) => project.id === id)?.title ?? id)
            : "No project",
        )
        .join(", "),
    });
  if (rules.due)
    chips.push({ key: "due", name: "Due", value: DUE_LABELS[rules.due] });
  if (rules.planned)
    chips.push({
      key: "planned",
      name: "Planned",
      value: PLANNED_LABELS[rules.planned],
    });
  return chips.map((chip) => ({ ...chip, rest: without(chip.key) }));
}
