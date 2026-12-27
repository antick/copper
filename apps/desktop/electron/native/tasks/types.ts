import type { IssuePriority, IssueStatus, ProjectStatus } from "./constants";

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
  icon: string;
  workflow: TaskWorkflowColumn[];
  archived: boolean;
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
