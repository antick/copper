import { CopperError } from "../errors";
import { openIndex } from "../index/db";
import { TYPE_ISSUE } from "./constants";
import type { IssueExtras } from "./fields";
import type { UpdateIssueInput } from "./types";

type Links = Pick<IssueExtras, "parent" | "blockedBy">;

function readLinks(dbPath: string): Map<string, Links> {
  const db = openIndex(dbPath);
  try {
    const rows = db
      .prepare("SELECT id, extra FROM tasks WHERE kind = ?")
      .all(TYPE_ISSUE) as { id: string; extra: string | null }[];
    return new Map(
      rows.map(({ id, extra }) => [id, JSON.parse(extra || "{}") as Links]),
    );
  } finally {
    db.close();
  }
}

/** Every id that an issue names as its parent or blocker, also a gone one. */
export const linkedIds = (dbPath: string): string[] =>
  [...readLinks(dbPath).values()].flatMap(({ parent, blockedBy = [] }) => [
    ...(parent ? [parent] : []),
    ...blockedBy,
  ]);

export const hasIssue = (dbPath: string, id: string) =>
  readLinks(dbPath).has(id);

/** The way from one issue to another, or nothing. Old loops end the search. */
function wayTo(
  start: string,
  end: string,
  next: (id: string) => readonly string[],
): string[] | undefined {
  const seen = new Set([start]);
  const queue: string[][] = [[start]];
  for (const way of queue) {
    const last = way[way.length - 1];
    if (last === end) return way;
    for (const id of next(last))
      if (!seen.has(id)) {
        seen.add(id);
        queue.push([...way, id]);
      }
  }
  return;
}

/**
 * Refuses a parent or a blocker that does not exist or that leads back to the
 * issue. Links that are already in the file can stay.
 */
export function checkIssueLinks(
  dbPath: string,
  id: string,
  { parent, blockedBy }: UpdateIssueInput,
  now?: Links,
): void {
  if (!parent && !blockedBy?.length) return;
  const links = readLinks(dbPath);
  const holder = parent && parent !== now?.parent ? parent : undefined;
  const blockers = (blockedBy ?? []).filter(
    (item) => !now?.blockedBy?.includes(item),
  );
  for (const item of [...(holder ? [holder] : []), ...blockers])
    if (!links.has(item))
      throw CopperError.notFound(`Issue ${item} was not found`);
  const loop =
    holder &&
    wayTo(holder, id, (item) => [links.get(item)?.parent ?? []].flat());
  if (loop)
    throw CopperError.invalid(
      `${holder} can’t hold ${id}, because it is part of it: ${loop.join(" in ")}`,
    );
  for (const blocker of blockers) {
    const way = wayTo(blocker, id, (item) => links.get(item)?.blockedBy ?? []);
    if (way)
      throw CopperError.invalid(
        `${id} can’t wait for ${blocker}, because that waits for it: ${way.join(" waits for ")}`,
      );
  }
}
