import { useEffect, useMemo } from "react";
import {
  filterIssues,
  groupIssues,
  type IssueFilter,
  type IssueGroupBy,
  type IssueSort,
  sortIssues,
} from "@/features/tasks/filter-issues";
import { type IssueFactsMap, nestIssues } from "@/features/tasks/issue-facts";
import { matchesRules } from "@/features/tasks/issue-rules";
import {
  normalizeProjectNavigation,
  sameIds,
} from "@/features/tasks/task-project-navigation";
import {
  effectiveTaskView,
  issuesForDestination,
} from "@/features/tasks/task-selectors";
import { activeProjects } from "@/features/tasks/workflow";
import type {
  TasksDestination,
  TasksProjectView,
  TasksView,
} from "@/lib/copper/settings";
import type { IssueRules } from "@/lib/copper/task-settings";
import type { TaskIssue, TaskProject } from "@/lib/copper/tasks";

export function useTaskWorkspaceModel({
  issues,
  projects,
  project,
  projectData,
  destination,
  projectView,
  view,
  query,
  sort,
  filter,
  groupBy,
  folded,
  rules,
  facts,
  today,
  projectOrder,
  pinnedProjects,
  projectsPending,
  onProjectOrderChange,
  onPinnedProjectsChange,
}: {
  issues: TaskIssue[];
  projects: TaskProject[];
  project: string | null;
  projectData?: TaskProject;
  destination: TasksDestination;
  projectView: TasksProjectView;
  view: TasksView;
  query: string;
  sort: IssueSort;
  filter: IssueFilter;
  groupBy: IssueGroupBy;
  folded: ReadonlySet<string>;
  rules: IssueRules;
  facts: IssueFactsMap;
  today: string;
  projectOrder: string[];
  pinnedProjects: string[];
  projectsPending: boolean;
  onProjectOrderChange: (ids: string[]) => void;
  onPinnedProjectsChange: (ids: string[]) => void;
}) {
  const projectNavigation = useMemo(
    () =>
      normalizeProjectNavigation(
        activeProjects(projects),
        projectOrder,
        pinnedProjects,
      ),
    [pinnedProjects, projectOrder, projects],
  );
  const visibleProjects = projectNavigation.projects;

  useEffect(() => {
    if (projectsPending) return;
    if (!sameIds(projectOrder, projectNavigation.projectOrder))
      onProjectOrderChange(projectNavigation.projectOrder);
    if (!sameIds(pinnedProjects, projectNavigation.pinnedProjects))
      onPinnedProjectsChange(projectNavigation.pinnedProjects);
  }, [
    onPinnedProjectsChange,
    onProjectOrderChange,
    pinnedProjects,
    projectNavigation,
    projectOrder,
    projectsPending,
  ]);

  const destinationIssues = useMemo(
    () => issuesForDestination(issues, destination, projects),
    [destination, issues, projects],
  );
  const scopedIssues = useMemo(
    () =>
      destinationIssues.filter(
        (issue) =>
          (destination !== "project" ||
            !project ||
            issue.project === project) &&
          matchesRules(issue, rules, facts, today),
      ),
    [destination, destinationIssues, facts, project, rules, today],
  );
  const selectedProject =
    projectData && !projectData.archived
      ? projectData
      : visibleProjects.find((item) => item.id === project);
  const effectiveView = effectiveTaskView(destination, projectView, view);
  /** The order in which the keyboard goes through the issues. */
  const navigableIssues = useMemo(() => {
    // These pages show other things than the issues of the list.
    if (destination === "waiting" || destination === "review") return [];
    const found = sortIssues(
      filterIssues(scopedIssues, filter, null, query, projects),
      sort,
    );
    if (effectiveView !== "list") return found;
    // As the list shows them. An issue with two labels is in it twice.
    return [
      ...new Set(
        groupIssues(found, groupBy).flatMap((group) =>
          nestIssues(group.issues, folded).map(({ issue }) => issue),
        ),
      ),
    ];
  }, [
    destination,
    effectiveView,
    filter,
    folded,
    groupBy,
    projects,
    query,
    scopedIssues,
    sort,
  ]);

  return {
    issues,
    projects,
    projectNavigation,
    visibleProjects,
    scopedIssues,
    selectedProject,
    navigableIssues,
    effectiveView,
  };
}
