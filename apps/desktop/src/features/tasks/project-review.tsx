import {
  type IssueFactsMap,
  useTaskContext,
} from "@/features/tasks/issue-facts";
import { ProjectIcon } from "@/features/tasks/project-icons";
import { RepeatPopover } from "@/features/tasks/repeat-popover";
import { formatTaskDate } from "@/features/tasks/task-selectors";
import { TaskState } from "@/features/tasks/task-ui";
import type {
  TaskIssue,
  TaskProject,
  UpdateProjectInput,
} from "@/lib/copper/tasks";
import { localDay } from "../../../shared/local-day";
import { daysBetween, nextRepeat, parseRepeat } from "../../../shared/repeat";

/** The day of the next look, or null for a project without an interval. */
export function nextReview(project: TaskProject, today: string): string | null {
  const rule = parseRepeat(project.review);
  if (!rule) return null;
  const { reviewed } = project;
  return reviewed ? nextRepeat(rule, reviewed, reviewed).day : today;
}

const isRunning = ({ archived, status }: TaskProject) =>
  !archived && status !== "completed" && status !== "canceled";

/** Projects whose review is due, longest wait first. */
export function projectsToReview(
  projects: readonly TaskProject[],
  today: string,
): TaskProject[] {
  return projects
    .flatMap((project) => {
      const day = isRunning(project) ? nextReview(project, today) : null;
      return day && day <= today ? [{ project, day }] : [];
    })
    .sort((a, b) => a.day.localeCompare(b.day))
    .map(({ project }) => project);
}

export function projectState(
  project: TaskProject,
  issues: readonly TaskIssue[],
  facts: IssueFactsMap,
) {
  const own = issues.filter((issue) => issue.project === project.id);
  const count = (test: (issue: TaskIssue) => boolean | undefined) =>
    own.filter(test).length;
  return {
    open: count(({ id }) => !facts.get(id)?.finished),
    ready: count(({ id }) => facts.get(id)?.ready),
    blocked: count(({ id }) => facts.get(id)?.blocked),
    lastChange: own
      .map(({ updated }) => updated)
      .sort()
      .at(-1),
  };
}

export function ProjectReviewPage({
  projects,
  onOpen,
  onNewIssue,
  onUpdate,
}: {
  projects: TaskProject[];
  onOpen: (id: string) => void;
  onNewIssue: (project: string) => void;
  onUpdate: (id: string, input: UpdateProjectInput) => void;
}) {
  const context = useTaskContext();
  if (!context) return null;
  const { today, issues, facts } = context;
  const due = projectsToReview(projects, today);
  const running = projects.filter(isRunning);
  const later = running
    .filter((project) => !due.includes(project))
    .sort((a, b) =>
      (nextReview(a, today) ?? "9999").localeCompare(
        nextReview(b, today) ?? "9999",
      ),
    );
  const card = (project: TaskProject, isDue: boolean) => {
    const { open, ready, blocked, lastChange } = projectState(
      project,
      issues,
      facts,
    );
    const day = nextReview(project, today);
    const quiet = lastChange
      ? daysBetween(localDay(new Date(lastChange)), today)
      : null;
    return (
      <article
        key={project.id}
        className="copper-project-review-card"
        data-due={isDue || undefined}
        aria-label={project.title}
      >
        <header>
          <ProjectIcon name={project.icon} size={15} />
          <b>{project.title}</b>
          <span>
            {isDue
              ? "Due for review"
              : day
                ? `Next ${formatTaskDate(day)}`
                : ""}
          </span>
          <RepeatPopover
            label="Review interval"
            value={project.review}
            today={today}
            dates={false}
            onChange={(review) => onUpdate(project.id, { review })}
          />
        </header>
        {isDue ? (
          <>
            <p>
              {open} open · {ready} ready · {blocked} blocked
              {quiet === null
                ? ""
                : quiet <= 0
                  ? " · changed today"
                  : ` · last change ${quiet} ${quiet === 1 ? "day" : "days"} ago`}
            </p>
            {open && !ready ? (
              <p className="copper-project-review-note" role="note">
                No issue is ready. The next step may be missing.
              </p>
            ) : null}
            <footer>
              <button
                type="button"
                className="copper-task-primary"
                onClick={() => onUpdate(project.id, { reviewed: today })}
              >
                Reviewed
              </button>
              <button
                type="button"
                className="copper-task-toolbar-button"
                onClick={() => onOpen(project.id)}
              >
                Open project
              </button>
              <button
                type="button"
                className="copper-task-toolbar-button"
                onClick={() => onNewIssue(project.id)}
              >
                Add next step
              </button>
            </footer>
          </>
        ) : null}
      </article>
    );
  };
  return (
    <section className="copper-task-content" aria-label="Project review">
      <header className="copper-task-content-header">
        <div className="copper-task-header-title">
          <h1>Project review</h1>
          <span>{due.length} due</span>
        </div>
      </header>
      <div className="copper-scroll copper-task-page">
        {running.length === 0 ? (
          <TaskState
            kind="empty"
            title="No projects to review"
            detail="Add a project, then choose how often to look at it."
          />
        ) : null}
        {due.map((project) => card(project, true))}
        {later.length ? (
          <section aria-label="Later">
            <h2>{due.length ? "Later" : "Nothing is due"}</h2>
            {later.map((project) => card(project, false))}
          </section>
        ) : null}
      </div>
    </section>
  );
}
