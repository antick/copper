import { isDay } from "../../../shared/note-todos";
import {
  DEFAULT_ISSUE_PRIORITY,
  DEFAULT_ISSUE_STATUS,
  DEFAULT_PROJECT_STATUS,
  FRONTMATTER_KEYS,
  ISSUE_PRIORITIES,
  type IssuePriority,
  type IssueStatus,
  PROJECT_STATUSES,
  type ProjectStatus,
} from "./constants";
import type { IssueWaiting, TaskComment, TaskIssue } from "./types";

export function asIssueStatus(value: unknown): IssueStatus {
  return typeof value === "string" && value.trim()
    ? value.trim()
    : DEFAULT_ISSUE_STATUS;
}

export function asIssuePriority(value: unknown): IssuePriority {
  return ISSUE_PRIORITIES.includes(value as IssuePriority)
    ? (value as IssuePriority)
    : DEFAULT_ISSUE_PRIORITY;
}

export function asProjectStatus(value: unknown): ProjectStatus {
  return PROJECT_STATUSES.includes(value as ProjectStatus)
    ? (value as ProjectStatus)
    : DEFAULT_PROJECT_STATUS;
}

export function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

export function asTaskComments(value: unknown): TaskComment[] {
  if (!Array.isArray(value)) return [];
  const comments: TaskComment[] = [];
  const ids = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const comment = item as Record<string, unknown>;
    const id = typeof comment.id === "string" ? comment.id.trim() : "";
    const body = typeof comment.body === "string" ? comment.body : "";
    const created =
      typeof comment.created === "string" ? comment.created.trim() : "";
    const updated =
      typeof comment.updated === "string" ? comment.updated.trim() : "";
    if (!id || ids.has(id) || !body.trim() || !created || !updated) continue;
    ids.add(id);
    const by = asText(comment.by);
    comments.push({ id, body, ...(by ? { by } : {}), created, updated });
  }
  return comments;
}

const asText = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

function asWaiting(value: unknown): IssueWaiting | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const item = value as Record<string, unknown>;
  const [text, by, at] = [item.text, item.by, item.at].map(asText);
  if (item.kind !== "question" && item.kind !== "review") return;
  if (!text) return;
  const options = asStringList(item.options);
  return {
    kind: item.kind,
    text,
    ...(options.length ? { options } : {}),
    by: by ?? "",
    at: at ?? "",
  };
}

/** Fields that most issues do not have. An empty one is left out. */
export type IssueExtras = Pick<
  TaskIssue,
  | "parent"
  | "blockedBy"
  | "planned"
  | "repeat"
  | "estimate"
  | "claimedBy"
  | "claimedAt"
  | "waiting"
>;

export function readExtras(values: Record<string, unknown>): IssueExtras {
  const planned = asText(values[FRONTMATTER_KEYS.planned]);
  const estimate = values[FRONTMATTER_KEYS.estimate];
  const blockedBy = [
    ...new Set(asStringList(values[FRONTMATTER_KEYS.blockedBy])),
  ].filter(Boolean);
  const extras: IssueExtras = {
    parent: asText(values[FRONTMATTER_KEYS.parent]),
    blockedBy: blockedBy.length ? blockedBy : undefined,
    planned: planned && isDay(planned) ? planned : undefined,
    repeat: asText(values[FRONTMATTER_KEYS.repeat]),
    estimate:
      typeof estimate === "number" && estimate > 0 ? estimate : undefined,
    claimedBy: asText(values[FRONTMATTER_KEYS.claimedBy]),
    claimedAt: asText(values[FRONTMATTER_KEYS.claimedAt]),
    waiting: asWaiting(values[FRONTMATTER_KEYS.waiting]),
  };
  return Object.fromEntries(
    Object.entries(extras).filter(([, value]) => value !== undefined),
  );
}

/** A change of these fields. Null or an empty list takes the field out. */
export type ExtrasChange = {
  [Key in keyof IssueExtras]?: IssueExtras[Key] | null;
};

export function writeExtras(
  values: Record<string, unknown>,
  change: ExtrasChange,
): Record<string, unknown> {
  const next = { ...values };
  for (const key of [
    "parent",
    "blockedBy",
    "planned",
    "repeat",
    "estimate",
    "claimedBy",
    "claimedAt",
    "waiting",
  ] as const) {
    const value = change[key];
    if (value === undefined) continue;
    if (value === null || (Array.isArray(value) && !value.length))
      delete next[FRONTMATTER_KEYS[key]];
    else next[FRONTMATTER_KEYS[key]] = value;
  }
  return next;
}

export function asOptionalString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function headingTitle(body: string, fallback: string): string {
  const heading = body.split("\n").find((line) => /^#\s+/.test(line));
  return heading?.replace(/^#\s+/, "").trim() || fallback;
}

/** The text without its title, which can have other text above it. */
export const withoutHeading = (body: string) =>
  body.replace(/^#\s+.*$\s*/m, "");

export function replaceHeading(body: string, title: string): string {
  if (/^#\s+/m.test(body)) {
    // A title can have signs such as `$&`, which mean something in a text.
    return body.replace(/^#\s+.*$/m, () => `# ${title}`);
  }
  const prefix = `# ${title}\n`;
  return body.length > 0 ? `${prefix}\n${body}` : `${prefix}`;
}

export function fileStemTitle(filePath: string): string {
  const name = filePath.split("/").at(-1) ?? filePath;
  return name.replace(/\.(md|markdown)$/i, "");
}

export function readString(
  values: Record<string, unknown>,
  key: string,
): unknown {
  return values[key];
}

export { FRONTMATTER_KEYS };
