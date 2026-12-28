import fs from "node:fs";
import path from "node:path";
import { ACTIVITY_DIR } from "../../../shared/task-paths";
import { resolveInVault } from "../path";
import type { IssueChange, TaskIssue } from "./types";

const MOST_SHOWN = 200;

const FIELDS = [
  "title",
  "status",
  "priority",
  "project",
  "labels",
  "due",
  "planned",
  "parent",
  "blockedBy",
  "repeat",
  "estimate",
  "claimedBy",
] as const satisfies readonly (keyof TaskIssue)[];

function activityPath(root: string, id: string): string {
  const name = id.replace(/[^\p{L}\p{N}#_-]/gu, "_");
  return resolveInVault(root, `${ACTIVITY_DIR}/${name}.jsonl`);
}

/** Ids that have a history, also those of issues that are gone. */
export function idsWithActivity(root: string): string[] {
  try {
    return fs
      .readdirSync(resolveInVault(root, ACTIVITY_DIR))
      .flatMap((name) => (name.endsWith(".jsonl") ? [name.slice(0, -6)] : []));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

/**
 * Adds lines to the history. A failure never stops the change itself. Returns
 * what takes these lines out again.
 */
export function recordChanges(
  root: string,
  id: string,
  changes: readonly Omit<IssueChange, "at" | "by">[],
  by?: string,
  at = new Date().toISOString(),
): () => void {
  if (!changes.length) return () => undefined;
  try {
    const file = activityPath(root, id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const lines = changes
      .map(
        (change) =>
          `${JSON.stringify({ at, ...(by ? { by } : {}), ...change })}\n`,
      )
      .join("");
    fs.appendFileSync(file, lines);
    return () => {
      const all = fs.readFileSync(file, "utf8");
      const from = all.lastIndexOf(lines);
      if (from >= 0)
        fs.writeFileSync(
          file,
          all.slice(0, from) + all.slice(from + lines.length),
        );
    };
  } catch (error) {
    console.warn("The history of an issue could not be written", error);
    return () => undefined;
  }
}

/** Which of the shown fields are different after a change. */
export function changedFields(before: TaskIssue, after: TaskIssue) {
  return FIELDS.flatMap((field) => {
    const [from, to] = [before[field], after[field]];
    // An empty list and no list are the same.
    const same = (value: unknown) =>
      JSON.stringify(
        value === undefined || (Array.isArray(value) && !value.length)
          ? null
          : value,
      );
    return same(from) === same(to) ? [] : [{ field, from, to }];
  });
}

/** The history of an issue, oldest first. Lines that are damaged are left out. */
export function readActivity(root: string, id: string): IssueChange[] {
  let source: string;
  try {
    source = fs.readFileSync(activityPath(root, id), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return source
    .split("\n")
    .flatMap((line) => {
      try {
        const change = JSON.parse(line) as IssueChange;
        return typeof change?.at === "string" &&
          typeof change.field === "string"
          ? [change]
          : [];
      } catch {
        return [];
      }
    })
    .slice(-MOST_SHOWN);
}
