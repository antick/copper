import {
  ArchiveRestore,
  MessageCircleQuestionMark,
  Plus,
  RotateCcw,
} from "lucide-react";
import type { Dispatch } from "react";
import { WorkspaceTopBar } from "@/components/shell/workspace-top-bar";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  type TaskTabsAction,
  type TaskTabsState,
  taskTabId,
} from "@/features/tasks/task-tabs";
import type { IssueViewDefinition } from "@/lib/copper/task-settings";
import type { TaskIssue, TaskProject } from "@/lib/copper/tasks";

const DESTINATION_LABELS = {
  all: "All issues",
  active: "Active",
  backlog: "Backlog",
  completed: "Completed",
  projects: "Projects",
  review: "Project review",
  waiting: "Waiting on you",
} as const;

function tabLabel(
  tab: TaskTabsState["tabs"][number],
  issues: TaskIssue[],
  projects: TaskProject[],
  views: readonly IssueViewDefinition[],
) {
  const target = tab.target;
  if (target.kind === "view")
    return views.find(({ id }) => id === target.id)?.name ?? "Issues";
  if (target.kind === "issue") {
    const issue = issues.find((item) => item.id === target.issue);
    return issue ? `${issue.id} · ${issue.title}` : target.issue;
  }
  if (target.kind === "project") {
    return (
      projects.find((item) => item.id === target.project)?.title ??
      target.project
    );
  }
  return DESTINATION_LABELS[target.destination];
}

export function TaskTopBar({
  state,
  dispatch,
  issues,
  projects,
  views,
  leftCollapsed,
  onRestoreSidebar,
  onShowArchived,
}: {
  state: TaskTabsState;
  dispatch: Dispatch<TaskTabsAction>;
  issues: TaskIssue[];
  projects: TaskProject[];
  views: readonly IssueViewDefinition[];
  leftCollapsed: boolean;
  onRestoreSidebar: () => void;
  onShowArchived: () => void;
}) {
  const waiting = issues.filter((issue) => issue.waiting).length;
  const active = state.tabs.find((tab) => tab.id === state.activeTabId);
  return (
    <WorkspaceTopBar
      tabs={state.tabs.map((tab) => ({
        id: tab.id,
        label: tabLabel(tab, issues, projects, views),
        preview: tab.preview,
      }))}
      activeId={state.activeTabId}
      tabListLabel="Open task tabs"
      onActivateTab={(id) => dispatch({ type: "activate", id })}
      onPinTab={(id) => dispatch({ type: "pin", id })}
      onCloseTab={(id) => dispatch({ type: "close", id })}
      onReorderTab={(from, to) => dispatch({ type: "reorder", from, to })}
      canGoBack={Boolean(active?.back.length)}
      canGoForward={Boolean(active?.forward.length)}
      onBack={() => dispatch({ type: "back" })}
      onForward={() => dispatch({ type: "forward" })}
      onRestoreSidebar={leftCollapsed ? onRestoreSidebar : undefined}
      firstVisible={leftCollapsed}
      actions={
        <>
          {waiting ? (
            <Tooltip content={`Waiting on you · ${waiting}`}>
              <IconButton
                label={`Waiting on you: ${waiting}`}
                className="copper-waiting-button"
                onClick={() =>
                  dispatch({
                    type: "navigate",
                    target: {
                      kind: "destination",
                      destination: "waiting",
                      view: "list",
                    },
                  })
                }
              >
                <MessageCircleQuestionMark size={15} strokeWidth={1.75} />
              </IconButton>
            </Tooltip>
          ) : null}
          <Tooltip content="Archived items">
            <IconButton label="Archived items" onClick={onShowArchived}>
              <ArchiveRestore size={15} strokeWidth={1.75} />
            </IconButton>
          </Tooltip>
          <Tooltip content="New task tab">
            <IconButton
              label="New task tab"
              onClick={() =>
                dispatch({
                  type: "open-preview",
                  id: taskTabId(),
                  target: {
                    kind: "destination",
                    destination: "all",
                    view: "board",
                  },
                })
              }
            >
              <Plus size={16} strokeWidth={1.75} />
            </IconButton>
          </Tooltip>
          <Tooltip content="Restore closed task tab">
            <IconButton
              label="Restore closed task tab"
              disabled={state.closed.length === 0}
              onClick={() => dispatch({ type: "reopen" })}
            >
              <RotateCcw size={15} strokeWidth={1.75} />
            </IconButton>
          </Tooltip>
        </>
      }
    />
  );
}
