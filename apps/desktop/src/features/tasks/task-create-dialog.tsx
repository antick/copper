import * as Dialog from "@radix-ui/react-dialog";
import { Gauge, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUSES,
} from "@/features/tasks/constants";
import { ProjectIcon } from "@/features/tasks/project-icons";
import { QuickValues } from "@/features/tasks/quick-values";
import {
  TaskDescriptionEditor,
  type TaskDescriptionEditorHandle,
} from "@/features/tasks/task-description-editor";
import {
  TASK_PRIORITY_OPTIONS,
  TaskDatePopover,
  TaskMutationError,
  TaskSelectMenu,
  TaskTextPopover,
} from "@/features/tasks/task-ui";
import {
  activeProjects,
  validStatusForProject,
  visibleProjectWorkflow,
} from "@/features/tasks/workflow";
import type {
  CreateIssueInput,
  CreateProjectInput,
  IssuePriority,
  IssueStatus,
  ProjectStatus,
  TaskProject,
} from "@/lib/copper/tasks";
import { parseQuickIssue } from "../../../shared/quick-issue";

const PROJECT_STATUS_OPTIONS = PROJECT_STATUSES.map((value) => ({
  value,
  label: PROJECT_STATUS_LABELS[value],
}));

export function TaskCreateDialog({
  vaultId,
  open,
  kind,
  projects,
  defaultProject,
  defaultStatus,
  onOpenChange,
  onSubmitIssue,
  onSubmitProject,
}: {
  vaultId: string;
  open: boolean;
  kind: "issue" | "project";
  projects: TaskProject[];
  defaultProject: string | null;
  defaultStatus: IssueStatus;
  onOpenChange: (open: boolean) => void;
  onSubmitIssue: (input: CreateIssueInput) => Promise<void>;
  onSubmitProject: (input: CreateProjectInput) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const descriptionRef = useRef<TaskDescriptionEditorHandle>(null);
  const [status, setStatus] = useState<IssueStatus>(defaultStatus);
  const [projectStatus, setProjectStatus] = useState<ProjectStatus>("planned");
  const [priority, setPriority] = useState<IssuePriority>("none");
  const [project, setProject] = useState(defaultProject ?? "");
  /** Whether the user chose the project here. It wins over the title then. */
  const [picked, setPicked] = useState(false);
  const [labels, setLabels] = useState("");
  const [due, setDue] = useState("");
  const [start, setStart] = useState("");
  const [target, setTarget] = useState("");
  /** Words at the end of the title that stay words. */
  const [kept, setKept] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setKept([]);
    setStatus(defaultStatus);
    setProjectStatus("planned");
    setPriority("none");
    setProject(defaultProject ?? "");
    setPicked(false);
    setLabels("");
    setDue("");
    setStart("");
    setTarget("");
    setSaving(false);
    setError(null);
  }, [open, defaultProject, defaultStatus]);

  const selectedProject = projects.find((item) => item.id === project);
  const statusOptions = [
    { value: "backlog", label: "Backlog" },
    ...visibleProjectWorkflow(selectedProject).map(({ id, label }) => ({
      value: id,
      label,
    })),
  ];

  const quick =
    kind === "issue"
      ? parseQuickIssue(
          title,
          new Date(),
          kept,
          picked ? [] : activeProjects(projects),
        )
      : null;

  async function submit() {
    const name = quick?.title ?? title.trim();
    if (!name || saving) return;
    setSaving(true);
    setError(null);
    try {
      const parsedLabels = labels
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      if (kind === "project") {
        await onSubmitProject({
          name,
          status: projectStatus,
          labels: parsedLabels,
          start: start || null,
          target: target || null,
        });
      } else {
        await onSubmitIssue({
          title: name,
          body: descriptionRef.current?.getValue().trim() || undefined,
          // A value picked in the form wins over one in the title.
          priority:
            priority === "none" ? (quick?.priority ?? priority) : priority,
          // The status of the form belongs to the project of the form.
          ...(quick?.project
            ? {
                project: quick.project,
                status: validStatusForProject(
                  status,
                  projects.find(({ id }) => id === quick.project),
                )
                  ? status
                  : "todo",
              }
            : { project: project || null, status }),
          labels: [...new Set([...parsedLabels, ...(quick?.labels ?? [])])],
          due: due || quick?.due || null,
          ...(quick?.planned ? { planned: quick.planned } : {}),
          ...(quick?.estimate ? { estimate: quick.estimate } : {}),
          ...(quick?.repeat ? { repeat: quick.repeat } : {}),
        });
      }
      onOpenChange(false);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : `The ${kind} could not be created. Try again.`,
      );
    } finally {
      setSaving(false);
    }
  }

  const heading = kind === "project" ? "New project" : "New issue";
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="copper-task-dialog-overlay" />
        <Dialog.Content
          className="copper-task-composer"
          aria-describedby={undefined}
        >
          <header className="copper-task-composer-header">
            <Dialog.Title>{heading}</Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="copper-icon-button"
                aria-label={`Close ${heading.toLowerCase()}`}
              >
                <X size={16} aria-hidden />
              </button>
            </Dialog.Close>
          </header>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <input
              autoFocus
              className="copper-task-composer-title"
              value={title}
              placeholder={kind === "project" ? "Project name" : "Issue title"}
              aria-label={
                kind === "project" ? "New project name" : "New issue title"
              }
              onChange={(event) => setTitle(event.target.value)}
            />
            <QuickValues
              found={quick?.found ?? []}
              onKeep={(text) => setKept((current) => [...current, text])}
            />
            {kind === "issue" ? (
              <TaskDescriptionEditor
                ref={descriptionRef}
                vaultId={vaultId}
                documentId="new-issue"
                body=""
                ariaLabel="Issue description"
                compact
              />
            ) : null}
            <div className="copper-task-property-row">
              {kind === "issue" ? (
                <>
                  <TaskSelectMenu
                    label="Issue status"
                    value={status}
                    options={statusOptions}
                    icon={<Gauge size={13} />}
                    onChange={setStatus}
                  />
                  <TaskSelectMenu
                    label="Issue priority"
                    value={priority}
                    options={TASK_PRIORITY_OPTIONS}
                    onChange={setPriority}
                  />
                  <TaskSelectMenu
                    label="Issue project"
                    value={quick?.project ?? project}
                    options={[
                      {
                        value: "",
                        label: "No project",
                        icon: <ProjectIcon name="folder" size={13} />,
                      },
                      ...activeProjects(projects).map((item) => ({
                        value: item.id,
                        label: item.title,
                        icon: <ProjectIcon name={item.icon} size={13} />,
                      })),
                    ]}
                    onChange={(nextProject) => {
                      setProject(nextProject);
                      setPicked(true);
                      const owner = projects.find(
                        (item) => item.id === nextProject,
                      );
                      if (!validStatusForProject(status, owner))
                        setStatus("todo");
                    }}
                  />
                  <TaskTextPopover
                    label="Issue labels"
                    value={labels}
                    placeholder="bug, ui"
                    onChange={setLabels}
                  />
                  <TaskDatePopover
                    label="Due date"
                    value={due}
                    onChange={setDue}
                  />
                </>
              ) : (
                <>
                  <TaskSelectMenu
                    label="Project status"
                    value={projectStatus}
                    options={PROJECT_STATUS_OPTIONS}
                    onChange={setProjectStatus}
                  />
                  <TaskTextPopover
                    label="Project labels"
                    value={labels}
                    placeholder="app, launch"
                    onChange={setLabels}
                  />
                  <TaskDatePopover
                    label="Start date"
                    value={start}
                    onChange={setStart}
                  />
                  <TaskDatePopover
                    label="Target date"
                    value={target}
                    onChange={setTarget}
                  />
                </>
              )}
            </div>
            <TaskMutationError message={error} />
            <footer className="copper-task-create-actions">
              <Dialog.Close asChild>
                <button type="button" className="copper-text-button">
                  Cancel
                </button>
              </Dialog.Close>
              <button
                type="submit"
                className="copper-task-primary"
                disabled={!title.trim() || saving}
              >
                {saving ? "Creating…" : `Create ${kind}`}
              </button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
