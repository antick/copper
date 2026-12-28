import { copperInvoke } from "@/lib/copper/invoke";

export { isArchivedPath as isArchivedTaskSourcePath } from "../../../shared/task-paths";

export type BaseIssueStatus =
  | "backlog"
  | "todo"
  | "in_progress"
  | "in_review"
  | "done"
  | "canceled";
export type IssueStatus = string;
export type IssuePriority = "none" | "low" | "medium" | "high" | "urgent";
export type ProjectStatus =
  | "planned"
  | "started"
  | "paused"
  | "completed"
  | "canceled";
export type WorkflowCategory =
  | "unstarted"
  | "started"
  | "completed"
  | "canceled";

export interface TaskWorkflowColumn {
  id: string;
  label: string;
  category: WorkflowCategory;
  hidden?: boolean;
}

export interface TaskComment {
  id: string;
  body: string;
  /** The program that wrote it. Empty for the user. */
  by?: string;
  created: string;
  updated: string;
}

/** What a program hands to the user. */
export interface IssueWaiting {
  kind: "question" | "review";
  text: string;
  options?: string[];
  by: string;
  at: string;
}

/** One change of an issue. `by` is empty for the user. */
export interface IssueChange {
  at: string;
  by?: string;
  field: string;
  from?: unknown;
  to?: unknown;
}

export interface TaskIssue {
  path: string;
  id: string;
  title: string;
  status: IssueStatus;
  priority: IssuePriority;
  project: string | null;
  labels: string[];
  due: string | null;
  rank: string;
  created: string;
  updated: string;
  /** The issue that this one is part of. */
  parent?: string;
  /** Issues that have to be done first. */
  blockedBy?: string[];
  /** The day the user means to work on it. */
  planned?: string;
  /** Words such as "every 2 weeks". See shared/repeat.ts. */
  repeat?: string;
  /** Minutes. */
  estimate?: number;
  /** The program that works on it. */
  claimedBy?: string;
  claimedAt?: string;
  waiting?: IssueWaiting;
  comments?: TaskComment[];
  body?: string;
  /** The issue that a repeat added when this one was finished. */
  next?: { id: string; due: string | null; planned?: string };
}

export interface ListIssuesOptions {
  includeArchived?: boolean;
}

export interface TaskProjectCounts {
  [status: string]: number;
  backlog: number;
  todo: number;
  in_progress: number;
  in_review: number;
  done: number;
  canceled: number;
}

export interface TaskProject {
  path: string;
  id: string;
  title: string;
  status: ProjectStatus;
  labels: string[];
  start: string | null;
  target: string | null;
  icon?: string;
  workflow?: TaskWorkflowColumn[];
  archived?: boolean;
  /** How often to look at the project, such as "every 2 weeks". */
  review?: string;
  /** The day of the last look. */
  reviewed?: string;
  counts: TaskProjectCounts;
  body?: string;
}

export interface CreateIssueInput {
  journalSource?: string;
  title: string;
  project?: string | null;
  status?: IssueStatus;
  priority?: IssuePriority;
  labels?: string[];
  due?: string | null;
  parent?: string | null;
  blockedBy?: string[];
  planned?: string | null;
  repeat?: string | null;
  /** Minutes. */
  estimate?: number | null;
  body?: string;
  afterId?: string | null;
}

export interface UpdateIssueInput {
  title?: string;
  status?: IssueStatus;
  priority?: IssuePriority;
  project?: string | null;
  labels?: string[];
  due?: string | null;
  parent?: string | null;
  blockedBy?: string[];
  planned?: string | null;
  repeat?: string | null;
  /** Minutes. */
  estimate?: number | null;
  rank?: string;
  body?: string;
  /** Undoes the end of the work, with its claim and its question. */
  undo?: boolean;
}

export interface MoveIssueInput {
  status?: IssueStatus;
  afterId?: string | null;
  beforeId?: string | null;
}

export interface CreateProjectInput {
  name: string;
  status?: ProjectStatus;
  labels?: string[];
  start?: string | null;
  target?: string | null;
  icon?: string;
  workflow?: TaskWorkflowColumn[];
}

export interface UpdateProjectInput {
  title?: string;
  status?: ProjectStatus;
  labels?: string[];
  start?: string | null;
  target?: string | null;
  icon?: string;
  workflow?: TaskWorkflowColumn[];
  review?: string | null;
  reviewed?: string | null;
  body?: string;
}

export interface UpdateProjectWorkflowInput {
  workflow: TaskWorkflowColumn[];
  archivedStatusId?: string;
  fallbackStatusId?: string;
}

export function listIssues(
  vaultId: string,
  options: ListIssuesOptions = {},
): Promise<TaskIssue[]> {
  return copperInvoke<TaskIssue[]>("list_issues", { vaultId, ...options });
}

export function getIssue(vaultId: string, id: string): Promise<TaskIssue> {
  return copperInvoke<TaskIssue>("get_issue", { vaultId, id });
}

export function createIssue(
  vaultId: string,
  input: CreateIssueInput,
): Promise<TaskIssue> {
  return copperInvoke<TaskIssue>("create_issue", { vaultId, ...input });
}

export function updateIssue(
  vaultId: string,
  id: string,
  input: UpdateIssueInput,
): Promise<TaskIssue> {
  return copperInvoke<TaskIssue>("update_issue", { vaultId, id, ...input });
}

export function moveIssue(
  vaultId: string,
  id: string,
  input: MoveIssueInput,
): Promise<TaskIssue> {
  return copperInvoke<TaskIssue>("move_issue", { vaultId, id, ...input });
}

export function addIssueComment(
  vaultId: string,
  id: string,
  body: string,
): Promise<TaskIssue> {
  return copperInvoke<TaskIssue>("add_issue_comment", {
    vaultId,
    id,
    body,
  });
}

export function updateIssueComment(
  vaultId: string,
  id: string,
  commentId: string,
  body: string,
): Promise<TaskIssue> {
  return copperInvoke<TaskIssue>("update_issue_comment", {
    vaultId,
    id,
    commentId,
    body,
  });
}

export function deleteIssueComment(
  vaultId: string,
  id: string,
  commentId: string,
): Promise<TaskIssue> {
  return copperInvoke<TaskIssue>("delete_issue_comment", {
    vaultId,
    id,
    commentId,
  });
}

export function issueActivity(
  vaultId: string,
  id: string,
): Promise<IssueChange[]> {
  return copperInvoke<IssueChange[]>("issue_activity", { vaultId, id });
}

/** Takes the issue back from the program that claimed it. */
export function releaseIssue(vaultId: string, id: string): Promise<TaskIssue> {
  return copperInvoke<TaskIssue>("release_issue", { vaultId, id });
}

export function answerIssue(
  vaultId: string,
  id: string,
  action: "answer" | "approve" | "changes",
  text?: string,
): Promise<TaskIssue> {
  return copperInvoke<TaskIssue>("answer_issue", { vaultId, id, action, text });
}

export function listProjects(vaultId: string): Promise<TaskProject[]> {
  return copperInvoke<TaskProject[]>("list_projects", { vaultId });
}

export function getProject(vaultId: string, id: string): Promise<TaskProject> {
  return copperInvoke<TaskProject>("get_project", { vaultId, id });
}

export function createProject(
  vaultId: string,
  input: CreateProjectInput,
): Promise<TaskProject> {
  return copperInvoke<TaskProject>("create_project", { vaultId, ...input });
}

export function updateProject(
  vaultId: string,
  id: string,
  input: UpdateProjectInput,
): Promise<TaskProject> {
  return copperInvoke<TaskProject>("update_project", { vaultId, id, ...input });
}

export function updateProjectWorkflow(
  vaultId: string,
  id: string,
  input: UpdateProjectWorkflowInput,
): Promise<TaskProject> {
  return copperInvoke<TaskProject>("update_project_workflow", {
    vaultId,
    id,
    ...input,
  });
}

export function archiveProject(vaultId: string, id: string): Promise<void> {
  return copperInvoke<void>("archive_project", { vaultId, id });
}

export function deleteProject(vaultId: string, id: string): Promise<void> {
  return copperInvoke<void>("delete_project", { vaultId, id });
}
