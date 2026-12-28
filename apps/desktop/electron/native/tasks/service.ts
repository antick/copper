import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isJournalSourcePath } from "../../../shared/journal";
import { fenceTracker } from "../../../shared/markdown-code";
import { isDay } from "../../../shared/note-todos";
import { isEstimate } from "../../../shared/quick-issue";
import {
  addDays,
  daysBetween,
  nextRepeat,
  parseRepeat,
  repeatText,
} from "../../../shared/repeat";
import {
  compareTaskOrder,
  firstRank,
  insertionRank,
  issueInsertionIndex,
} from "../../../shared/task-order";
import { CopperError } from "../errors";
import { createFile, createFolder, readFile, saveFile } from "../files/service";
import { openIndex } from "../index/db";
import { indexFilePath, indexSavedFile } from "../index/indexer";
import {
  type Frontmatter,
  parseFrontmatter,
  writeFrontmatter,
} from "../markdown/frontmatter";
import { toPosix } from "../path";
import { changedFields, idsWithActivity, recordChanges } from "./activity";
import {
  activeTaskArchivePatterns,
  isArchivedTaskSourcePath,
} from "./archive-service";
import {
  DEFAULT_ISSUE_PRIORITY,
  DEFAULT_ISSUE_STATUS,
  FRONTMATTER_KEYS,
  ISSUES_DIR,
  PROJECTS_DIR,
  TASKS_DIR,
  TYPE_ISSUE,
} from "./constants";
import { withCreationLock } from "./creation-lock";
import {
  asIssuePriority,
  asIssueStatus,
  asOptionalString,
  asStringList,
  asTaskComments,
  type ExtrasChange,
  fileStemTitle,
  headingTitle,
  type IssueExtras,
  readExtras,
  replaceHeading,
  withoutHeading,
  writeExtras,
} from "./fields";
import { allocateIssueId, slugifyTitle } from "./ids";
import { checkIssueLinks, hasIssue, linkedIds } from "./issue-links";
import { isFinished, visibleStatus } from "./issue-status";
import { migrateTaskStorage } from "./storage";
import { discoverTaskIdentities } from "./task-discovery";
import { fallbackTaskId } from "./task-identity";
import { findTaskPath, sameTaskIdentity } from "./task-lookup";
import type {
  CreateIssueInput,
  MoveIssueInput,
  TaskComment,
  TaskIssue,
  TaskWorkflowColumn,
  UpdateIssueInput,
} from "./types";
import type { TaskCreationSnapshot, TaskWriteSnapshot } from "./write-rollback";
import {
  rollbackTaskCreations,
  rollbackTaskWrites,
  snapshotTaskCreation,
} from "./write-rollback";

function nowIso(): string {
  return new Date().toISOString();
}

export function ensureTaskFolders(root: string): void {
  migrateTaskStorage(root);
  createFolder(root, TASKS_DIR);
  createFolder(root, ISSUES_DIR);
  createFolder(root, PROJECTS_DIR);
}

function uniquePath(root: string, directory: string, stem: string): string {
  let candidate = `${directory}/${stem}.md`;
  let suffix = 2;
  while (fs.existsSync(path.join(root, candidate))) {
    candidate = `${directory}/${stem}-${suffix}.md`;
    suffix += 1;
  }
  return candidate;
}

function issueFromParsed(relative: string, parsed: Frontmatter): TaskIssue {
  const storedId = parsed.values[FRONTMATTER_KEYS.id];
  const id =
    typeof storedId === "string" && storedId.length > 0
      ? storedId
      : fallbackTaskId(relative, "issue");
  const title = headingTitle(parsed.body, fileStemTitle(relative));
  return {
    path: toPosix(relative),
    id,
    title,
    status: asIssueStatus(parsed.values[FRONTMATTER_KEYS.status]),
    priority: asIssuePriority(parsed.values[FRONTMATTER_KEYS.priority]),
    project: asOptionalString(parsed.values[FRONTMATTER_KEYS.project]),
    labels: asStringList(parsed.values[FRONTMATTER_KEYS.labels]),
    due: asOptionalString(parsed.values[FRONTMATTER_KEYS.due]),
    rank:
      typeof parsed.values[FRONTMATTER_KEYS.rank] === "string"
        ? String(parsed.values[FRONTMATTER_KEYS.rank])
        : firstRank(),
    created: asOptionalString(parsed.values[FRONTMATTER_KEYS.created]) ?? "",
    updated: asOptionalString(parsed.values[FRONTMATTER_KEYS.updated]) ?? "",
    ...readExtras(parsed.values),
    comments: asTaskComments(parsed.values[FRONTMATTER_KEYS.comments]),
    body: parsed.body,
  };
}

function writeIssueValues(
  values: Record<string, unknown>,
  issue: Omit<TaskIssue, "path" | "body" | "title" | keyof IssueExtras> &
    ExtrasChange & { title?: string },
): Record<string, unknown> {
  return {
    ...writeExtras(values, issue),
    [FRONTMATTER_KEYS.type]: TYPE_ISSUE,
    [FRONTMATTER_KEYS.id]: issue.id,
    [FRONTMATTER_KEYS.status]: issue.status,
    [FRONTMATTER_KEYS.priority]: issue.priority,
    [FRONTMATTER_KEYS.project]: issue.project,
    [FRONTMATTER_KEYS.labels]: issue.labels,
    [FRONTMATTER_KEYS.due]: issue.due,
    [FRONTMATTER_KEYS.rank]: issue.rank,
    [FRONTMATTER_KEYS.created]: issue.created,
    [FRONTMATTER_KEYS.updated]: issue.updated,
  };
}

function labelsFor(
  db: ReturnType<typeof openIndex>,
  filePath: string,
): string[] {
  return db
    .prepare("SELECT label FROM task_labels WHERE path = ? ORDER BY label")
    .all(filePath)
    .map((row) => (row as { label: string }).label);
}

export function listIssues(
  dbPath: string,
  options: { includeArchived?: boolean } = {},
): TaskIssue[] {
  const db = openIndex(dbPath);
  try {
    const archivePatterns = activeTaskArchivePatterns();
    const sql = options.includeArchived
      ? `SELECT path, id, status, priority, project_id, due, rank, title, created, updated, extra
         FROM tasks WHERE kind = ? ORDER BY rank ASC, id ASC`
      : `SELECT path, id, status, priority, project_id, due, rank, title, created, updated, extra
         FROM tasks
         WHERE kind = ? AND path NOT LIKE ? AND path NOT LIKE ?
         ORDER BY rank ASC, id ASC`;
    const query = db.prepare(sql);
    const rows = (
      options.includeArchived
        ? query.all(TYPE_ISSUE)
        : query.all(TYPE_ISSUE, ...archivePatterns)
    ) as Array<{
      path: string;
      id: string;
      status: string;
      priority: string;
      project_id: string | null;
      due: string | null;
      rank: string;
      title: string;
      created: string | null;
      updated: string | null;
      extra: string | null;
    }>;
    return rows
      .filter(
        (row) => options.includeArchived || !isArchivedTaskSourcePath(row.path),
      )
      .map((row) => ({
        path: row.path,
        id: row.id,
        title: row.title,
        status: asIssueStatus(row.status),
        priority: asIssuePriority(row.priority),
        project: row.project_id,
        labels: labelsFor(db, row.path),
        due: row.due,
        rank: row.rank,
        created: row.created ?? "",
        updated: row.updated ?? "",
        ...(row.extra ? (JSON.parse(row.extra) as IssueExtras) : {}),
      }));
  } finally {
    db.close();
  }
}

export function getIssue(root: string, id: string): TaskIssue {
  return readIssueAt(root, findIssuePath(root, id));
}

function readIssueAt(root: string, relative: string): TaskIssue {
  const [source] = readFile(root, relative);
  return issueFromParsed(relative, parseFrontmatter(source));
}

/** Reads a known issue again. Only when it moved are all notes searched. */
function readAgain(root: string, { id, path }: TaskIssue): TaskIssue {
  try {
    const issue = readIssueAt(root, path);
    if (issue.id === id) return issue;
  } catch {
    // The search tells what is wrong.
  }
  return getIssue(root, id);
}

function findIssuePath(root: string, id: string): string {
  return findTaskPath(root, "issue", id);
}

export function createIssue(
  root: string,
  dbPath: string,
  input: CreateIssueInput,
  issueIdPrefix?: string,
  by?: string,
): TaskIssue {
  return withCreationLock(dbPath, () =>
    addIssue(root, dbPath, input, issueIdPrefix, by),
  );
}

/** Values from a form or another program, before they reach a file. */
function checkExtras(
  input: Pick<UpdateIssueInput, keyof ExtrasChange & keyof UpdateIssueInput>,
) {
  if (input.planned && !isDay(input.planned))
    throw CopperError.invalid("The planned day looks like 2026-12-31");
  if (input.repeat && !parseRepeat(input.repeat))
    throw CopperError.invalid(
      `Copper does not know the repeat “${input.repeat}”. Try “every 2 weeks”.`,
    );
  if (input.estimate != null && !isEstimate(input.estimate))
    throw CopperError.invalid("The estimate is 1 to 1440 minutes");
}

/** The fields of a change that most issues do not have. */
const extrasOf = ({
  parent,
  blockedBy,
  planned,
  repeat,
  estimate,
}: UpdateIssueInput): ExtrasChange => ({
  parent,
  blockedBy,
  planned,
  repeat,
  estimate,
});

function addIssue(
  root: string,
  dbPath: string,
  input: CreateIssueInput,
  issueIdPrefix?: string,
  by?: string,
): TaskIssue {
  checkExtras(input);
  const source = input.journalSource;
  if (source !== undefined) {
    const [path, hash, extra] = source.split("@");
    if (
      !isJournalSourcePath(path) ||
      !/^[a-f0-9]{64}$/.test(hash) ||
      extra !== undefined
    )
      throw CopperError.invalid("Invalid Journal conversion source");
  }
  ensureTaskFolders(root);
  const tasks = discoverTaskIdentities(root);
  if (source !== undefined) {
    // The marker is written atomically with the issue and survives index rebuilds.
    const prior = tasks.find(
      (task) => task.kind === "issue" && task.journalSource === source,
    );
    if (prior) {
      if (prior.archived)
        throw CopperError.invalid(
          "The converted issue is archived. Restore it before retrying.",
        );
      return readIssueAt(root, prior.relative);
    }
  }
  // A new issue must not take over the history or the links of a deleted one.
  const id = allocateIssueId(root, issueIdPrefix, tasks, [
    ...idsWithActivity(root),
    ...linkedIds(dbPath),
  ]);
  checkIssueLinks(dbPath, id, input);
  const title = input.title.trim() || "Untitled";
  const created = nowIso();
  const status = input.status ?? DEFAULT_ISSUE_STATUS;
  const column = listIssues(dbPath).filter((issue) => issue.status === status);
  const named = input.afterId
    ? column.find((issue) => issue.id === input.afterId)
    : undefined;
  const after = named ?? column.at(-1);
  const creations: TaskCreationSnapshot[] = [];
  return writeAtPosition(
    root,
    dbPath,
    column,
    after ? column.indexOf(after) + 1 : 0,
    (rank) => {
      const relative = uniquePath(
        root,
        ISSUES_DIR,
        `${id}-${slugifyTitle(title)}`,
      );
      const extra = source ? input.body?.trimEnd() : input.body?.trim();
      const body = extra ? `# ${title}\n\n${extra}\n` : `# ${title}\n`;
      const parsed: Frontmatter = {
        raw: "",
        body,
        values: writeIssueValues(source ? { journalSource: source } : {}, {
          id,
          status,
          priority: input.priority ?? DEFAULT_ISSUE_PRIORITY,
          project: input.project ?? null,
          labels: input.labels ?? [],
          due: input.due ?? null,
          rank,
          created,
          updated: created,
          ...extrasOf(input),
        }),
      };
      const contents = writeFrontmatter(parsed, "");
      const createdPath = createFile(root, relative, contents);
      creations.push(snapshotTaskCreation(createdPath, contents));
      indexFilePath(dbPath, root, createdPath);
      recordChanges(root, id, [{ field: "created" }], by);
      return readIssueAt(root, createdPath);
    },
    creations,
  );
}

function updateIssueInternal(
  root: string,
  dbPath: string,
  id: string,
  input: UpdateIssueInput & ExtrasChange,
  onWrite?: (snapshot: TaskWriteSnapshot) => void,
  by?: string,
  /** A search reads every note, so a caller that knows the file says it. */
  relative = findIssuePath(root, id),
): TaskIssue {
  const [source, revision] = readFile(root, relative);
  const parsed = parseFrontmatter(source);
  const current = issueFromParsed(relative, parsed);
  checkIssueLinks(dbPath, current.id, input, current);
  const title = input.title?.trim() ?? current.title;
  const body =
    input.body !== undefined
      ? input.title
        ? replaceHeading(input.body, title)
        : input.body
      : input.title
        ? replaceHeading(parsed.body, title)
        : parsed.body;
  const nextValues = writeIssueValues(parsed.values, {
    id: current.id,
    status: input.status ?? current.status,
    priority: input.priority ?? current.priority,
    project: input.project === undefined ? current.project : input.project,
    labels: input.labels ?? current.labels,
    due: input.due === undefined ? current.due : input.due,
    rank: input.rank ?? current.rank,
    created: current.created || nowIso(),
    updated: nowIso(),
    ...extrasOf(input),
    claimedBy: input.claimedBy,
    claimedAt: input.claimedAt,
    waiting: input.waiting,
  });
  const next = writeFrontmatter(
    { ...parsed, values: nextValues, body },
    source,
  );
  let snapshot: TaskWriteSnapshot | undefined;
  if (next !== source) {
    const { hash } = saveFile(root, relative, next, revision.hash);
    snapshot = { path: relative, source, writtenHash: hash };
    onWrite?.(snapshot);
  }
  // A caller that follows the writes takes them back after an error.
  (onWrite ? indexFilePath : indexSavedFile)(dbPath, root, relative);
  const changed = readIssueAt(root, relative);
  const changes = changedFields(current, changed);
  const forget = recordChanges(root, current.id, changes, by);
  if (snapshot) snapshot.forget = forget;
  return changed;
}

/** The text of an issue for its next round: nothing is ticked. */
function freshBody(body: string): string {
  const inFence = fenceTracker();
  return withoutHeading(body)
    .split("\n")
    .map((line) =>
      inFence(line)
        ? line
        : line.replace(
            /^((?:[ \t]|>)*(?:[-*+]|\d{1,9}[.)])[ \t]+\[)[xX](\][ \t])/,
            "$1 $2",
          ),
    )
    .join("\n");
}

/** Adds the issue after this one. The dates keep their distance. */
function addNextIssue(
  root: string,
  dbPath: string,
  done: TaskIssue,
  issueIdPrefix?: string,
  by?: string,
  columns?: readonly TaskWorkflowColumn[],
): TaskIssue | undefined {
  const rule = parseRepeat(done.repeat);
  if (!rule) return;
  const anchor = done.due ?? done.planned ?? null;
  const next = nextRepeat(rule, anchor && isDay(anchor) ? anchor : null);
  // A plan after the due date was a delay of this round only.
  const plannedBefore =
    done.planned && done.due && isDay(done.due)
      ? Math.min(0, daysBetween(done.due, done.planned))
      : 0;
  return addIssue(
    root,
    dbPath,
    {
      title: done.title,
      project: done.project,
      status: visibleStatus(dbPath, done, DEFAULT_ISSUE_STATUS, columns),
      priority: done.priority,
      labels: done.labels,
      due: done.due || !done.planned ? next.day : null,
      planned: done.planned ? addDays(next.day, plannedBefore) : null,
      // Someone can have deleted the parent or written another estimate.
      parent: done.parent && hasIssue(dbPath, done.parent) ? done.parent : null,
      estimate:
        done.estimate && isEstimate(done.estimate) ? done.estimate : null,
      repeat: repeatText(next.rule),
      body: freshBody(done.body ?? ""),
    },
    issueIdPrefix ?? done.id.replace(/-?\d+$/, ""),
    by,
  );
}

/** Null takes the repeat out, and nothing leaves it as it is. */
const repeatAfter = (before: TaskIssue, { repeat }: UpdateIssueInput) =>
  (repeat === undefined ? before.repeat : repeat) ?? undefined;

/** Claims and questions of issues that ended, for an undo in this window. */
type End = Pick<TaskIssue, "claimedBy" | "claimedAt" | "waiting">;
const ended = new Map<string, End>();
const endedKey = (root: string, id: string) => JSON.stringify([root, id]);

function rememberEnd(root: string, dbPath: string, before: TaskIssue) {
  // The end of canceled work is known already.
  if (isFinished(dbPath, before)) return;
  const { id, claimedBy, claimedAt, waiting } = before;
  if (claimedBy || waiting)
    ended.set(endedKey(root, id), { claimedBy, claimedAt, waiting });
  else ended.delete(endedKey(root, id));
}

/** What an undo of the end brings back, unless someone took the issue since. */
function endUndone(
  root: string,
  dbPath: string,
  before: TaskIssue,
  { status = before.status, project = before.project }: UpdateIssueInput,
): End {
  // From done back to canceled, the work is still over.
  if (isFinished(dbPath, { status, project })) return {};
  const key = endedKey(root, before.id);
  const back = ended.get(key);
  ended.delete(key);
  return back &&
    isFinished(dbPath, before) &&
    !before.claimedBy &&
    !before.waiting
    ? back
    : {};
}

/**
 * Work that ends here is no longer claimed or waiting. A repeat goes on in a
 * new issue, and leaves this one so that it can never add a second.
 */
function finishing(
  dbPath: string,
  before: TaskIssue,
  input: UpdateIssueInput,
): (UpdateIssueInput & ExtrasChange) | undefined {
  if (input.status === undefined) return;
  const after = {
    status: input.status,
    project: input.project === undefined ? before.project : input.project,
  };
  const completed =
    after.status !== "canceled" && isFinished(dbPath, after, "completed");
  const end = endOf(before, completed, input);
  if (!isFinished(dbPath, before))
    return isFinished(dbPath, after) ? end : undefined;
  // Canceled work kept its repeat, which goes on when it was done after all.
  return end.repeat === null && !isFinished(dbPath, before, "completed")
    ? end
    : undefined;
}

/** Whether this change ends a repeating issue, so that the next one is added. */
export const addsNext = (
  dbPath: string,
  before: TaskIssue,
  input: UpdateIssueInput,
) => finishing(dbPath, before, input)?.repeat === null;

/** Only completed work repeats, not canceled work. */
function endOf(
  before: TaskIssue,
  completed: boolean,
  input: UpdateIssueInput = {},
): UpdateIssueInput & ExtrasChange {
  return {
    claimedBy: null,
    claimedAt: null,
    waiting: null,
    ...(completed && parseRepeat(repeatAfter(before, input))
      ? { repeat: null }
      : {}),
  };
}

export function updateIssue(
  root: string,
  dbPath: string,
  id: string,
  input: UpdateIssueInput & ExtrasChange,
  by?: string,
): TaskIssue {
  checkExtras(input);
  const first = getIssue(root, id);
  const planned = finishing(dbPath, first, input);
  if (planned?.repeat !== null) {
    const back = input.undo ? endUndone(root, dbPath, first, input) : {};
    const changed = updateIssueInternal(
      root,
      dbPath,
      id,
      { ...input, ...planned, ...back },
      undefined,
      by,
      first.path,
    );
    if (planned) rememberEnd(root, dbPath, first);
    return changed;
  }
  return withCreationLock(dbPath, () => {
    // Another program can have finished it while this one waited.
    const before = readAgain(root, first);
    const end = finishing(dbPath, before, input);
    const writes: TaskWriteSnapshot[] = [];
    try {
      const done = updateIssueInternal(
        root,
        dbPath,
        id,
        { ...input, ...end },
        (snapshot) => writes.push(snapshot),
        by,
        before.path,
      );
      if (end) rememberEnd(root, dbPath, before);
      return end?.repeat === null
        ? withNext(
            root,
            dbPath,
            { ...done, repeat: repeatAfter(before, input) },
            by,
          )
        : done;
    } catch (error) {
      rollbackTaskWrites(root, dbPath, writes);
      throw error;
    }
  });
}

/** `done` still names its repeat here, although the file no longer does. */
function withNext(
  root: string,
  dbPath: string,
  done: TaskIssue,
  by?: string,
): TaskIssue {
  const next = addNextIssue(root, dbPath, done, undefined, by);
  const { repeat: _repeat, ...rest } = done;
  return next
    ? { ...rest, next: { id: next.id, due: next.due, planned: next.planned } }
    : rest;
}

export function updateIssueForTransaction(
  root: string,
  dbPath: string,
  id: string,
  input: UpdateIssueInput,
  onWrite: (snapshot: TaskWriteSnapshot) => void,
): TaskIssue {
  return updateIssueInternal(root, dbPath, id, input, onWrite);
}

/**
 * Finishes an issue as part of a larger change, for example because its column
 * went away or now means done. A repeat goes on in a new issue.
 */
export function finishIssueForTransaction(
  root: string,
  dbPath: string,
  id: string,
  { id: status, category }: Pick<TaskWorkflowColumn, "id" | "category">,
  /** All columns of the project after the change. */
  columns: readonly TaskWorkflowColumn[],
  onWrite: (snapshot: TaskWriteSnapshot) => void,
  onCreate: (snapshot: TaskCreationSnapshot) => void,
): void {
  const before = getIssue(root, id);
  const end = endOf(before, category === "completed");
  const input = { status, ...end };
  const done = updateIssueInternal(
    root,
    dbPath,
    id,
    input,
    onWrite,
    undefined,
    before.path,
  );
  if (end.repeat !== null) return;
  const next = addNextIssue(
    root,
    dbPath,
    { ...done, repeat: before.repeat },
    undefined,
    undefined,
    columns,
  );
  if (next)
    onCreate(snapshotTaskCreation(next.path, readFile(root, next.path)[0]));
}

function commentBody(value: string): string {
  const body = typeof value === "string" ? value.trim() : "";
  if (!body) throw CopperError.invalid("Comment body is required");
  return body;
}

function mutateIssueComments(
  root: string,
  dbPath: string,
  id: string,
  mutate: (comments: TaskComment[], updated: string) => TaskComment[],
): TaskIssue {
  const relative = findIssuePath(root, id);
  const [source, revision] = readFile(root, relative);
  const parsed = parseFrontmatter(source);
  const updated = nowIso();
  const comments = mutate(
    asTaskComments(parsed.values[FRONTMATTER_KEYS.comments]),
    updated,
  );
  const values = {
    ...parsed.values,
    [FRONTMATTER_KEYS.comments]: comments,
    [FRONTMATTER_KEYS.updated]: updated,
  };
  const next = writeFrontmatter({ ...parsed, values }, source);
  if (next !== source) saveFile(root, relative, next, revision.hash);
  indexSavedFile(dbPath, root, relative);
  return readIssueAt(root, relative);
}

export function addIssueComment(
  root: string,
  dbPath: string,
  id: string,
  body: string,
  by?: string,
): TaskIssue {
  const commentBodyValue = commentBody(body);
  return mutateIssueComments(root, dbPath, id, (comments, updated) => [
    ...comments,
    {
      id: randomUUID(),
      body: commentBodyValue,
      ...(by ? { by } : {}),
      created: updated,
      updated,
    },
  ]);
}

export function updateIssueComment(
  root: string,
  dbPath: string,
  id: string,
  commentId: string,
  body: string,
): TaskIssue {
  const commentBodyValue = commentBody(body);
  return mutateIssueComments(root, dbPath, id, (comments, updated) => {
    const index = comments.findIndex((comment) => comment.id === commentId);
    if (index < 0) {
      throw CopperError.notFound(`Comment ${commentId} was not found`);
    }
    const next = [...comments];
    const current = next[index];
    next[index] = { ...current, body: commentBodyValue, updated };
    return next;
  });
}

export function deleteIssueComment(
  root: string,
  dbPath: string,
  id: string,
  commentId: string,
): TaskIssue {
  return mutateIssueComments(root, dbPath, id, (comments) => {
    const index = comments.findIndex((comment) => comment.id === commentId);
    if (index < 0) {
      throw CopperError.notFound(`Comment ${commentId} was not found`);
    }
    return comments.filter((comment) => comment.id !== commentId);
  });
}

export function moveIssue(
  root: string,
  dbPath: string,
  id: string,
  input: MoveIssueInput,
): TaskIssue {
  const first = getIssue(root, id);
  // The next issue needs a new id. The state is read again under the lock.
  return finishing(dbPath, first, input)?.repeat === null
    ? withCreationLock(dbPath, () =>
        placeIssue(root, dbPath, id, input, readAgain(root, first)),
      )
    : placeIssue(root, dbPath, id, input, first);
}

function placeIssue(
  root: string,
  dbPath: string,
  id: string,
  input: MoveIssueInput,
  before: TaskIssue,
): TaskIssue {
  const issues = listIssues(dbPath);
  const current =
    issues.find((issue) => issue.id === id) ??
    issues.find((issue) => sameTaskIdentity("issue", issue.id, id));
  if (!current) {
    throw CopperError.notFound(`Issue ${id} was not found`);
  }
  const status = input.status ?? current.status;
  const end = finishing(dbPath, before, input);
  const column = issues
    .filter(
      (issue) =>
        issue.status === status && !sameTaskIdentity("issue", issue.id, id),
    )
    .sort(compareTaskOrder);
  return writeAtPosition(
    root,
    dbPath,
    column,
    issueInsertionIndex(column, input),
    (rank, onWrite) => {
      const moved = updateIssueInternal(
        root,
        dbPath,
        id,
        { status, rank, ...end },
        onWrite,
        undefined,
        before.path,
      );
      if (end) rememberEnd(root, dbPath, before);
      return end?.repeat === null
        ? withNext(root, dbPath, { ...moved, repeat: before.repeat })
        : moved;
    },
  );
}

function writeAtPosition(
  root: string,
  dbPath: string,
  column: TaskIssue[],
  index: number,
  write: (
    rank: string,
    onWrite?: (snapshot: TaskWriteSnapshot) => void,
  ) => TaskIssue,
  creations: TaskCreationSnapshot[] = [],
): TaskIssue {
  const { rank, repairs } = insertionRank(column, index);
  const writes: TaskWriteSnapshot[] = [];
  const trackWrite = (snapshot: TaskWriteSnapshot) => writes.push(snapshot);
  try {
    for (const repair of repairs) {
      updateIssueInternal(
        root,
        dbPath,
        repair.id,
        { rank: repair.rank },
        trackWrite,
      );
    }
    return write(rank, trackWrite);
  } catch (error) {
    rollbackTaskWrites(root, dbPath, writes);
    rollbackTaskCreations(root, dbPath, creations);
    throw error;
  }
}
