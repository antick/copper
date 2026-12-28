import {
  type Dispatch,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useState,
} from "react";
import { useLocalDay } from "@/features/journal/use-local-day";
import { useIssueBulkUpdate } from "@/features/tasks/issue-bulk-update";
import {
  issueFacts,
  type TaskContext,
  TaskContextProvider,
} from "@/features/tasks/issue-facts";
import { IssueFilterBar } from "@/features/tasks/issue-filter-bar";
import { hasRules } from "@/features/tasks/issue-rules";
import {
  emptyIssueSelection,
  issueSelectionReducer,
} from "@/features/tasks/issue-selection";
import { IssueSurface } from "@/features/tasks/issue-surface";
import { IssueView } from "@/features/tasks/issue-view";
import { WaitingPage } from "@/features/tasks/issue-waiting";
import { ProjectDirectory } from "@/features/tasks/project-directory";
import {
  ProjectReviewPage,
  projectsToReview,
} from "@/features/tasks/project-review";
import { ProjectWorkspace } from "@/features/tasks/project-workspace";
import {
  useCreateIssue,
  useCreateProject,
  useMoveIssue,
  useTaskIssue,
  useTaskIssues,
  useTaskProject,
  useTaskProjects,
  useUpdateIssue,
  useUpdateProject,
} from "@/features/tasks/queries";
import { rememberStatus } from "@/features/tasks/status-undo";
import {
  TaskManagementDialogs,
  useTaskManagement,
} from "@/features/tasks/task-management";
import { TaskOverlays } from "@/features/tasks/task-overlays";
import {
  duplicateIssueInput,
  taskSurfaceTitle,
} from "@/features/tasks/task-selectors";
import {
  resolveTaskTarget,
  type TaskTabsAction,
  type TaskTabsState,
  taskTabId,
} from "@/features/tasks/task-tabs";
import { TaskState } from "@/features/tasks/task-ui";
import { TaskWorkspaceFrame } from "@/features/tasks/task-workspace-chrome";
import { TaskWorkspaceIssueToolbar } from "@/features/tasks/task-workspace-issue-toolbar";
import {
  useTaskTargetValidation,
  useTaskWorkspaceShortcuts,
} from "@/features/tasks/task-workspace-shortcuts";
import {
  useIssuePeek,
  useTaskComposer,
  useTaskNavigation,
} from "@/features/tasks/task-workspace-state";
import { useIssueCommentActions } from "@/features/tasks/use-issue-comment-actions";
import { useTaskArchivedItemsDialog } from "@/features/tasks/use-task-archived-items-dialog";
import { useTaskWorkspaceIssueControls } from "@/features/tasks/use-task-workspace-issue-controls";
import { useTaskWorkspaceModel } from "@/features/tasks/use-task-workspace-model";
import { isBaseBoardStatus, projectWorkflow } from "@/features/tasks/workflow";
import type {
  IssueColumnId,
  IssueViewDefinition,
} from "@/lib/copper/task-settings";
import type {
  CreateIssueInput,
  CreateProjectInput,
  TaskIssue,
  TaskProject,
  UpdateIssueInput,
} from "@/lib/copper/tasks";
import { localDay } from "../../../shared/local-day";
import { isEstimate } from "../../../shared/quick-issue";
import { parseRepeat } from "../../../shared/repeat";

const NO_VIEWS: IssueViewDefinition[] = [];
const NO_ISSUES: TaskIssue[] = [];
const NO_PROJECTS: TaskProject[] = [];

export function TasksWorkspace({
  vaultId,
  vaultName = "Vault",
  platform,
  leftCollapsed = false,
  onToggleLeft,
  tabsState,
  onTabsAction,
  projectOrder = [],
  pinnedProjects = [],
  listColumnWidths = {},
  onProjectOrderChange = ignoreIds,
  onPinnedProjectsChange = ignoreIds,
  onListColumnWidthsChange = ignoreWidths,
  views = NO_VIEWS,
  onViewsChange = ignoreViews,
}: {
  vaultId: string;
  vaultName?: string;
  platform?: string;
  leftCollapsed?: boolean;
  onToggleLeft?: () => void;
  tabsState: TaskTabsState;
  onTabsAction: Dispatch<TaskTabsAction>;
  projectOrder?: string[];
  pinnedProjects?: string[];
  listColumnWidths?: Partial<Record<IssueColumnId, number>>;
  onProjectOrderChange?: (ids: string[]) => void;
  onPinnedProjectsChange?: (ids: string[]) => void;
  onListColumnWidthsChange?: (
    widths: Partial<Record<IssueColumnId, number>>,
  ) => void;
  views?: IssueViewDefinition[];
  onViewsChange?: (views: IssueViewDefinition[]) => void;
}) {
  const activeTab =
    tabsState.tabs.find((tab) => tab.id === tabsState.activeTabId) ??
    tabsState.tabs[0];
  const target = activeTab.target;
  const {
    destination,
    project,
    projectView,
    view,
    issue: issueTabId,
    savedView: savedViewId,
  } = resolveTaskTarget(target);
  const [selection, dispatchSelection] = useReducer(
    issueSelectionReducer,
    emptyIssueSelection,
  );
  const selectedIds = new Set(selection.ids);
  const {
    peekIssueId,
    selectedIssueId,
    openIssue,
    openIssueTab,
    handleOpenIssue,
    closeIssue,
  } = useIssuePeek(issueTabId, onTabsAction, (id) =>
    dispatchSelection({ type: "focus", id }),
  );
  const issuesQuery = useTaskIssues(vaultId);
  const projectsQuery = useTaskProjects(vaultId);
  // A tab keeps its issue while another one is open over it.
  const tabQuery = useTaskIssue(vaultId, issueTabId);
  const peekQuery = useTaskIssue(vaultId, peekIssueId);
  const projectQuery = useTaskProject(
    vaultId,
    destination === "project" ? project : null,
  );
  const updateIssue = useUpdateIssue(vaultId);
  const commentActions = useIssueCommentActions(vaultId);
  const { failure: bulkFailure, updateIssues } = useIssueBulkUpdate(
    (id, input) => updateIssue.mutateAsync({ id, input }),
  );
  /** Restores the status and the place an issue had. */
  const statusUndo = (ids: string[]) =>
    rememberStatus(issuesQuery.data ?? [], ids, (id, input) =>
      updateIssue.mutateAsync({ id, input }),
    );
  async function changeIssues(ids: string[], input: UpdateIssueInput) {
    const offerUndo = statusUndo(ids);
    const failed = await updateIssues(ids, input);
    offerUndo(input, failed);
    return failed;
  }
  async function changeIssue(id: string, input: UpdateIssueInput) {
    const offerUndo = statusUndo([id]);
    const changed = await updateIssue.mutateAsync({ id, input });
    offerUndo(input, [], changed.next);
    return changed;
  }
  const updateProject = useUpdateProject(vaultId);
  const moveIssue = useMoveIssue(vaultId);
  const createIssue = useCreateIssue(vaultId);
  const duplicateIssue = useCreateIssue(vaultId);
  const createProject = useCreateProject(vaultId);
  const { composer, openComposer, closeComposer, takeFocus } =
    useTaskComposer();
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const { controls, labelDialog, openLabels } = useTaskWorkspaceIssueControls(
    issuesQuery.data ?? [],
    updateIssues,
  );
  const {
    filter,
    setFilter,
    rules,
    setRules,
    showView,
    groupBy,
    sort,
    query,
    searchInput,
    setSearchInput,
    visibleProperties,
    searchRef,
    editLabels,
  } = controls;

  const issuesData = issuesQuery.data ?? NO_ISSUES;
  const projects = projectsQuery.data ?? NO_PROJECTS;
  const today = localDay(useLocalDay());
  const facts = useMemo(
    () => issueFacts(issuesData, projects),
    [issuesData, projects],
  );
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const toggleFold = useCallback(
    (id: string) =>
      setFolded((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );
  const savedView = views.find(({ id }) => id === savedViewId);
  // Only opening another view changes the filters, not saving this one.
  const [shownView, setShownView] = useState<string | null>(null);
  const opened = savedView?.id ?? null;
  useEffect(() => {
    if (issueTabId || opened === shownView) return;
    setShownView(opened);
    showView(savedView);
  }, [issueTabId, opened, savedView, showView, shownView]);
  const labels = useMemo(
    () =>
      [...new Set(issuesData.flatMap((issue) => issue.labels))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [issuesData],
  );
  const archivedItems = useTaskArchivedItemsDialog(
    vaultId,
    projects,
    projectsQuery.isPending,
  );
  const workspaceModel = useTaskWorkspaceModel({
    issues: issuesData,
    projects,
    project,
    projectData: projectQuery.data,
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
    projectsPending: projectsQuery.isPending,
    onProjectOrderChange,
    onPinnedProjectsChange,
  });
  const {
    issues,
    projectNavigation,
    visibleProjects,
    scopedIssues,
    selectedProject,
    navigableIssues,
    effectiveView,
  } = workspaceModel;
  useTaskTargetValidation({
    target,
    issues,
    projects: visibleProjects,
    views,
    pending: issuesQuery.isPending || projectsQuery.isPending,
    dispatch: onTabsAction,
  });
  const { selectDestination, selectProject, navigateView } = useTaskNavigation({
    destination,
    project,
    view,
    savedView: savedView?.id,
    onTabsAction,
    onNavigate: closeIssue,
  });
  const management = useTaskManagement({
    vaultId,
    activeProjectId: destination === "project" ? project : null,
    onTabsAction,
  });
  const projectOverviewReady =
    projectView !== "overview" || Boolean(projectQuery.data);

  useTaskWorkspaceShortcuts({
    issues,
    navigableIssues,
    selectedIssueId,
    selectedCount: selection.ids.length,
    focusedId: selection.focusedId,
    composerOpen: composer !== null,
    view,
    searchRef,
    onOpenComposer: openComposer,
    onCloseComposer: closeComposer,
    onCloseIssue: closeIssue,
    onOpenIssue: openIssue,
    onNavigateView: navigateView,
    onUpdateIssue: changeIssue,
    openLabels,
    onClearSelection: () => dispatchSelection({ type: "clear" }),
    onToggleSelection: (id) => dispatchSelection({ type: "toggle", id }),
  });

  async function submitIssue(input: CreateIssueInput) {
    const created = await createIssue.mutateAsync(input);
    takeFocus()?.focus();
    openIssue(created.id);
  }
  async function submitProject(input: CreateProjectInput) {
    const created = await createProject.mutateAsync(input);
    onTabsAction({
      type: "navigate",
      target: { kind: "project", project: created.id, view: "overview" },
    });
  }
  const viewState = { status: filter, rules, groupBy, sort };
  const openSavedView = (id: string, mode: "current" | "tab" = "current") => {
    const next = { kind: "view", id, view } as const;
    onTabsAction(
      mode === "tab"
        ? { type: "open-pinned", id: taskTabId(), target: next }
        : { type: "navigate", target: next },
    );
    closeIssue();
  };
  const filterBar = (
    <IssueFilterBar
      state={viewState}
      view={savedView}
      projects={projects}
      onRulesChange={setRules}
      onClear={() => showView()}
      onSave={(name) => {
        const id = taskTabId();
        // A view stands outside of the project, so it names the project.
        const own =
          destination === "project" && project
            ? { ...rules, projects: [project] }
            : rules;
        setRules(own);
        onViewsChange([...views, { id, name, ...viewState, rules: own }]);
        // The filters are already the ones of the new view.
        setShownView(id);
        openSavedView(id);
      }}
      onUpdate={() =>
        onViewsChange(
          views.map((item) =>
            item.id === savedView?.id ? { ...item, ...viewState } : item,
          ),
        )
      }
    />
  );
  const taskContext: TaskContext = {
    vaultId,
    today,
    issues: issuesData,
    projects,
    facts,
    folded,
    toggleFold,
    open: openIssue,
    create: (input) => createIssue.mutateAsync(input),
  };
  const issueToolbar = (
    <TaskWorkspaceIssueToolbar
      controls={controls}
      labels={labels}
      projects={visibleProjects}
      view={effectiveView}
      onViewChange={navigateView}
    />
  );
  const issueSurface = (
    <IssueSurface
      title={
        savedView?.name ?? taskSurfaceTitle(destination, selectedProject?.title)
      }
      filterBar={filterBar}
      filtered={filter !== "all" || hasRules(rules)}
      showHeader={destination !== "project"}
      view={effectiveView}
      issues={scopedIssues}
      projects={projects}
      project={destination === "project" ? project : null}
      pending={issuesQuery.isPending}
      error={issuesQuery.isError}
      mutationError={
        bulkFailure
          ? new Error(
              `${bulkFailure.ids.length} issue${bulkFailure.ids.length === 1 ? "" : "s"} could not be updated.`,
            )
          : (moveIssue.error ??
            duplicateIssue.error ??
            (workspaceError ? new Error(workspaceError) : null) ??
            (!management.projectAction &&
            !management.workflowAction &&
            management.error
              ? new Error(management.error)
              : null))
      }
      onRetryMutation={
        bulkFailure
          ? () => void updateIssues(bulkFailure.ids, bulkFailure.input)
          : moveIssue.isError
            ? () => moveIssue.mutate(moveIssue.variables)
            : duplicateIssue.isError
              ? () => duplicateIssue.mutate(duplicateIssue.variables)
              : undefined
      }
      toolbar={destination === "project" ? undefined : issueToolbar}
      filter={filter}
      groupBy={groupBy}
      sort={sort}
      query={searchInput}
      visibleProperties={visibleProperties}
      selectedIds={selectedIds}
      onRetry={() => void issuesQuery.refetch()}
      onSearch={setSearchInput}
      onFilter={(next) => {
        setFilter(next);
        setRules({});
      }}
      onOpenIssue={handleOpenIssue}
      onFocusIssue={(id) => dispatchSelection({ type: "focus", id })}
      onToggleIssue={(id) => dispatchSelection({ type: "toggle", id })}
      onRangeIssue={(id, order) =>
        dispatchSelection({ type: "range", id, order })
      }
      onContextIssue={(id) => dispatchSelection({ type: "context", id })}
      onUpdateIssues={(ids, input) => void changeIssues(ids, input)}
      onEditLabels={editLabels}
      onDuplicate={(issue) => {
        const input = duplicateIssueInput(issue);
        // Someone can have deleted the parent.
        if (!facts.has(input.parent ?? "")) delete input.parent;
        // Values that Copper can't read stay in the first file.
        if (!parseRepeat(input.repeat)) delete input.repeat;
        if (!isEstimate(input.estimate)) delete input.estimate;
        duplicateIssue.mutate(input);
      }}
      columnWidths={listColumnWidths}
      onColumnWidthsChange={onListColumnWidthsChange}
      onMove={(id, input) => {
        const offerUndo = statusUndo([id]);
        moveIssue.mutate(
          { id, input },
          { onSuccess: ({ next }) => offerUndo(input, [], next) },
        );
      }}
      onMoveRejected={setWorkspaceError}
      onNewIssue={(status) => {
        setWorkspaceError(null);
        const owner =
          status && !isBaseBoardStatus(status)
            ? visibleProjects.find((item) =>
                projectWorkflow(item).some((column) => column.id === status),
              )
            : undefined;
        openComposer("issue", {
          project: destination === "project" ? project : (owner?.id ?? null),
          status: status ?? "todo",
        });
      }}
      onAddColumn={
        selectedProject
          ? () => management.openWorkflowAction("add", selectedProject)
          : undefined
      }
      onRenameColumn={
        selectedProject
          ? (column) =>
              management.openWorkflowAction("rename", selectedProject, column)
          : undefined
      }
      onMoveColumn={
        selectedProject
          ? (column, direction) =>
              void management.moveColumn(selectedProject, column, direction)
          : undefined
      }
      onReorderColumn={
        selectedProject
          ? (fromId, toId) =>
              void management.reorderColumn(selectedProject, fromId, toId)
          : undefined
      }
      onHideColumn={
        selectedProject
          ? (column) =>
              void management.setColumnHidden(selectedProject, column, true)
          : undefined
      }
      onShowColumn={
        selectedProject
          ? (column) =>
              void management.setColumnHidden(selectedProject, column, false)
          : undefined
      }
      onArchiveColumn={
        selectedProject
          ? (column) =>
              management.openWorkflowAction("archive", selectedProject, column)
          : undefined
      }
    />
  );

  return (
    <TaskContextProvider value={taskContext}>
      <TaskWorkspaceFrame
        projects={visibleProjects}
        issues={issues}
        destination={destination}
        selectedProject={project}
        vaultName={vaultName}
        platform={platform}
        leftCollapsed={leftCollapsed}
        onShowArchived={archivedItems.show}
        tabsState={tabsState}
        onTabsAction={onTabsAction}
        onToggleLeft={() => onToggleLeft?.()}
        onSelectDestination={selectDestination}
        onSelectProject={selectProject}
        onNewProject={() => openComposer("project")}
        onProjectAction={management.openProjectAction}
        projectOrder={projectNavigation.projectOrder}
        pinnedProjects={projectNavigation.pinnedProjects}
        onProjectOrderChange={onProjectOrderChange}
        onPinnedProjectsChange={onPinnedProjectsChange}
        views={views}
        selectedView={savedView?.id ?? null}
        onSelectView={openSavedView}
        onViewsChange={onViewsChange}
        reviewCount={projectsToReview(visibleProjects, today).length}
      >
        {issueTabId ? (
          tabQuery.data ? (
            <IssueView
              key={tabQuery.data.id}
              vaultId={vaultId}
              issue={tabQuery.data}
              projects={projects}
              variant="tab"
              onClose={() =>
                onTabsAction({ type: "close", id: tabsState.activeTabId })
              }
              onUpdate={(input) => changeIssue(issueTabId, input)}
              commentActions={commentActions(issueTabId)}
            />
          ) : tabQuery.isError ? (
            <TaskState
              kind="error"
              title="Issue could not be loaded"
              action={
                <button type="button" onClick={() => void tabQuery.refetch()}>
                  Retry
                </button>
              }
            />
          ) : (
            <TaskState kind="loading" title="Loading issue" />
          )
        ) : destination === "waiting" ? (
          <WaitingPage vaultId={vaultId} />
        ) : destination === "review" ? (
          <ProjectReviewPage
            projects={visibleProjects}
            onOpen={selectProject}
            onNewIssue={(id) =>
              openComposer("issue", { project: id, status: "todo" })
            }
            onUpdate={(id, input) => updateProject.mutate({ id, input })}
          />
        ) : destination === "projects" ? (
          <ProjectDirectory
            projects={visibleProjects}
            pending={projectsQuery.isPending}
            error={projectsQuery.isError}
            onRetry={() => void projectsQuery.refetch()}
            onOpen={selectProject}
            onNew={() => openComposer("project")}
            onProjectAction={management.openProjectAction}
          />
        ) : destination === "project" ? (
          selectedProject && projectOverviewReady ? (
            <ProjectWorkspace
              vaultId={vaultId}
              key={selectedProject.id}
              project={selectedProject}
              view={projectView}
              onViewChange={(next) =>
                onTabsAction({
                  type: "navigate",
                  target: {
                    kind: "project",
                    project: selectedProject.id,
                    view: next,
                  },
                })
              }
              onUpdate={(input) =>
                updateProject.mutateAsync({ id: selectedProject.id, input })
              }
              onNewIssue={() =>
                openComposer("issue", {
                  project: selectedProject.id,
                  status: "todo",
                })
              }
              toolbar={projectView === "overview" ? undefined : issueToolbar}
            >
              {issueSurface}
            </ProjectWorkspace>
          ) : projectQuery.isError ? (
            <TaskState
              kind="error"
              title="Project could not be loaded"
              action={
                <button
                  type="button"
                  onClick={() => void projectQuery.refetch()}
                >
                  Retry
                </button>
              }
            />
          ) : (
            <TaskState kind="loading" title="Loading project" />
          )
        ) : (
          issueSurface
        )}
        <TaskOverlays
          vaultId={vaultId}
          issue={peekIssueId ? peekQuery.data : undefined}
          projects={projects}
          composer={composer?.kind ?? null}
          defaultProject={composer?.project ?? null}
          defaultStatus={composer?.status ?? "todo"}
          onCloseIssue={closeIssue}
          onOpenIssueTab={() => peekIssueId && openIssueTab(peekIssueId)}
          onUpdateIssue={(input) =>
            peekIssueId ? changeIssue(peekIssueId, input) : Promise.resolve()
          }
          commentActions={commentActions(peekIssueId)}
          onCloseComposer={closeComposer}
          onSubmitIssue={submitIssue}
          onSubmitProject={submitProject}
        />
        <TaskManagementDialogs management={management} issues={issues} />
        {archivedItems.dialog}
        {labelDialog}
      </TaskWorkspaceFrame>
    </TaskContextProvider>
  );
}

function ignoreViews(_views: IssueViewDefinition[]) {}
function ignoreIds(_ids: string[]) {}
function ignoreWidths(_widths: Partial<Record<IssueColumnId, number>>) {}
