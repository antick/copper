/** Work on issues for the command line and for other AI apps. */
import { isDay, TODO_PRIORITIES } from "../../../shared/note-todos";
import { CopperError } from "../errors";
import { ISSUE_PRIORITIES, type IssuePriority } from "./constants";
import { headingTitle, replaceHeading } from "./fields";
import { isFinished, statusCategory, statusReader } from "./issue-status";
import { claimIssue, handToUser, releaseIssue } from "./issue-work";
import { listProjects } from "./project-service";
import {
  addIssueComment,
  createIssue,
  getIssue,
  listIssues,
  updateIssue,
} from "./service";
import type { TaskIssue, TaskProject, UpdateIssueInput } from "./types";

export interface AgentPlace {
  root: string;
  db: string;
  /** Name of the program, shown to the user. */
  by: string;
  issueIdPrefix?: string;
  /** Issues and projects that this program must not see. */
  hides?: (item: Pick<TaskIssue, "path" | "labels">) => boolean;
  /** Runs a change of an issue, or refuses it. */
  changes?: <T>(issue: TaskIssue, run: () => T) => T;
  /** Refuses a new issue where this program must not write. */
  assertCanAdd?: () => void;
}

export interface IssueListOptions {
  ready?: boolean;
  status?: string;
  project?: string;
  label?: string;
  limit?: number;
}

export interface AgentIssueInput {
  title?: string;
  body?: string;
  status?: string;
  priority?: string;
  project?: string;
  labels?: string[];
  due?: string;
  planned?: string;
  parent?: string;
  blockedBy?: string[];
  repeat?: string;
  estimate?: number;
}

const MOST = 200;

/** What a program sees of an issue in a list. */
const brief = (issue: TaskIssue, ready: boolean) => ({
  id: issue.id,
  title: issue.title,
  status: issue.status,
  priority: issue.priority,
  project: issue.project,
  labels: issue.labels,
  due: issue.due,
  ...(issue.planned ? { planned: issue.planned } : {}),
  ...(issue.parent ? { parent: issue.parent } : {}),
  ...(issue.blockedBy ? { blocked_by: issue.blockedBy } : {}),
  ...(issue.estimate ? { estimate_minutes: issue.estimate } : {}),
  ...(issue.repeat ? { repeat: issue.repeat } : {}),
  ...(issue.claimedBy ? { claimed_by: issue.claimedBy } : {}),
  ...(issue.waiting ? { waiting_on_user: issue.waiting.text } : {}),
  ready,
});
export type AgentIssue = ReturnType<typeof brief>;

const ORDER = [...TODO_PRIORITIES, "none"];

/**
 * The text of an issue with its title once. A program sends the title back
 * when it changes the text that it read, and text can stand above it.
 */
function textOf(sent: string, title: string | undefined, now?: TaskIssue) {
  const body = sent.trim();
  const heading = headingTitle(body, "");
  const has = [title, now?.title].some((one) => one?.trim() === heading);
  // The heading of a file is the title. A new file gets it from its title.
  if (!now) return has ? body.replace(/^#\s+.*$\s*/m, "") : body;
  const next = title?.trim() ?? now.title;
  return `${has ? replaceHeading(body, next) : `# ${next}\n\n${body}`}\n`;
}

export function agentIssues(place: AgentPlace) {
  const { root, db, by, hides } = place;
  const visible = () => listIssues(db).filter((issue) => !hides?.(issue));
  /** An issue by its id. A hidden one looks like one that is not there. */
  const find = (id: string) => {
    const issue = getIssue(root, id);
    if (hides?.(issue)) throw CopperError.notFound(`Issue ${id} was not found`);
    return issue;
  };
  const change = (id: string, run: (issue: TaskIssue) => TaskIssue) => {
    const issue = find(id);
    const work = () => run(issue);
    return briefOf(place.changes ? place.changes(issue, work) : work());
  };
  const readyTest = (issues: readonly TaskIssue[]) => {
    const { finished } = statusReader(db);
    const open = new Set(
      issues.flatMap((issue) => (finished(issue) ? [] : [issue.id])),
    );
    return (issue: TaskIssue) =>
      open.has(issue.id) &&
      issue.status !== "backlog" &&
      issue.status !== "in_review" &&
      !issue.claimedBy &&
      !issue.waiting &&
      !issue.blockedBy?.some((id) => open.has(id));
  };
  const briefOf = (issue: TaskIssue) =>
    brief(issue, readyTest(listIssues(db))(issue));
  const projectOf = (name: string): TaskProject => {
    const match = listProjects(db).find(
      (project) =>
        !project.archived &&
        !hides?.(project) &&
        (project.id === name ||
          project.title.toLowerCase() === name.toLowerCase()),
    );
    if (!match) throw CopperError.notFound(`There is no project ${name}`);
    return match;
  };

  /** Checks values from outside. An empty text takes a value out. */
  function inputOf(input: AgentIssueInput, now?: TaskIssue): UpdateIssueInput {
    const { due, planned, status } = input;
    // Links that are there can stay, also those to hidden or deleted issues.
    const linked = (id: string) =>
      !id || id === now?.parent || now?.blockedBy?.includes(id)
        ? id
        : find(id).id;
    const parent = input.parent && linked(input.parent);
    const blockedBy = input.blockedBy?.map(linked);
    const priority = input.priority === "" ? "none" : input.priority;
    if (
      priority !== undefined &&
      !(ISSUE_PRIORITIES as readonly string[]).includes(priority)
    )
      throw CopperError.invalid(
        `The priority is one of ${ISSUE_PRIORITIES.join(", ")}`,
      );
    for (const [name, day] of [
      ["due", due],
      ["planned", planned],
    ])
      if (day && !isDay(day))
        throw CopperError.invalid(`The ${name} day looks like 2026-12-31`);
    const project =
      input.project === undefined
        ? undefined
        : input.project
          ? projectOf(input.project).id
          : null;
    if (
      status !== undefined &&
      !statusCategory(db, {
        status,
        project: project === undefined ? (now?.project ?? null) : project,
      })
    )
      throw CopperError.invalid(`There is no status ${status}`);
    // As in Copper, a status that the new project does not have starts again.
    const lost =
      now &&
      status === undefined &&
      project !== undefined &&
      !statusCategory(db, { status: now.status, project });
    const orNull = (value: string | undefined) =>
      value === undefined ? undefined : value || null;
    const { title, body, labels, estimate } = input;
    if (title !== undefined && !title.trim())
      throw CopperError.invalid("The title is empty");
    return Object.fromEntries(
      Object.entries({
        title,
        status: lost ? "todo" : status,
        priority: priority as IssuePriority | undefined,
        project,
        labels: labels?.map((label) => label.trim()).filter(Boolean),
        due: orNull(due),
        planned: orNull(planned),
        parent: orNull(parent),
        blockedBy,
        repeat: orNull(input.repeat),
        estimate: estimate === 0 ? null : estimate,
        body: body === undefined ? undefined : textOf(body, title, now),
      }).filter(([, value]) => value !== undefined),
    );
  }

  return {
    list(options: IssueListOptions = {}): AgentIssue[] {
      const all = visible();
      const ready = readyTest(listIssues(db));
      const project = options.project ? projectOf(options.project).id : null;
      const { status, label } = options;
      const { finished } = statusReader(db);
      return all
        .filter(
          (issue) =>
            (!options.ready || ready(issue)) &&
            (status ? issue.status === status : !finished(issue)) &&
            (!project || issue.project === project) &&
            (!label || issue.labels.includes(label)),
        )
        .sort(
          (a, b) =>
            ORDER.indexOf(a.priority) - ORDER.indexOf(b.priority) ||
            (a.due ?? "9999").localeCompare(b.due ?? "9999"),
        )
        .slice(0, Math.min(MOST, options.limit ?? 50))
        .map((issue) => brief(issue, ready(issue)));
    },
    read(id: string) {
      const issue = find(id);
      const children = visible().filter(({ parent }) => parent === issue.id);
      return {
        ...briefOf(issue),
        path: issue.path,
        body: issue.body ?? "",
        comments: (issue.comments ?? []).map(({ body, created, by: who }) => ({
          by: who ?? "user",
          created,
          body,
        })),
        sub_issues: children.map((child) => ({
          id: child.id,
          title: child.title,
          status: child.status,
        })),
      };
    },
    create(input: AgentIssueInput & { title: string }) {
      place.assertCanAdd?.();
      return createIssue(
        root,
        db,
        { ...inputOf(input), title: input.title },
        place.issueIdPrefix,
        by,
      );
    },
    update: (id: string, input: AgentIssueInput) =>
      change(id, (issue) => {
        if (issue.claimedBy && issue.claimedBy !== by)
          throw CopperError.invalid(
            `${issue.id} is claimed by ${issue.claimedBy}`,
          );
        const next = inputOf(input, issue);
        if (!Object.keys(next).length)
          throw CopperError.invalid("Say what to change");
        const after = { ...issue, ...next } as TaskIssue;
        // The end of a repeating issue adds the next one.
        if (
          after.repeat &&
          !isFinished(db, issue) &&
          isFinished(db, after, "completed")
        )
          place.assertCanAdd?.();
        return updateIssue(root, db, issue.id, next, by);
      }),
    comment: (id: string, text: string) =>
      change(id, (issue) => addIssueComment(root, db, issue.id, text, by)),
    claim: (id: string) =>
      change(id, (issue) => claimIssue(root, db, issue.id, by)),
    release: (id: string) =>
      change(id, (issue) => releaseIssue(root, db, issue.id, by)),
    ask: (id: string, text: string, options?: string[]) =>
      change(id, (issue) =>
        handToUser(root, db, issue.id, { kind: "question", text, options, by }),
      ),
    handOver: (id: string, text: string) =>
      change(id, (issue) =>
        handToUser(root, db, issue.id, { kind: "review", text, by }),
      ),
  };
}
