import { IssueFilterMenu } from "@/features/tasks/issue-filter-menu";
import { TaskIssueToolbar } from "@/features/tasks/task-workspace-chrome";
import type { useTaskIssueControls } from "@/features/tasks/use-task-issue-controls";
import type { TasksView } from "@/lib/copper/settings";
import type { TaskProject } from "@/lib/copper/tasks";

export function TaskWorkspaceIssueToolbar({
  controls,
  view,
  labels,
  projects,
  onViewChange,
}: {
  controls: ReturnType<typeof useTaskIssueControls>;
  view: TasksView;
  labels: readonly string[];
  projects: readonly TaskProject[];
  onViewChange: (view: TasksView) => void;
}) {
  return (
    <TaskIssueToolbar
      searchRef={controls.searchRef}
      query={controls.searchInput}
      filterMenu={
        <IssueFilterMenu
          filter={controls.filter}
          onFilterChange={controls.setFilter}
          rules={controls.rules}
          onRulesChange={controls.setRules}
          labels={labels}
          projects={projects}
        />
      }
      groupBy={controls.groupBy}
      sort={controls.sort}
      visibleProperties={controls.visibleProperties}
      view={view}
      onQueryChange={controls.setSearchInput}
      onGroupByChange={controls.setGroupBy}
      onSortChange={controls.setSort}
      onToggleProperty={(property) =>
        controls.setVisibleProperties((current) => {
          const next = new Set(current);
          if (next.has(property)) next.delete(property);
          else next.add(property);
          return next;
        })
      }
      onViewChange={onViewChange}
    />
  );
}
