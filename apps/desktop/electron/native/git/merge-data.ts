import { type Habit, parseHabits } from "../../../shared/habits";
import { LOCKS_FILE } from "../../../shared/locks";
import { parseReview, type ReviewedNote } from "../../../shared/note-review";
import { ACTIVITY_DIR, COPPER_DIR } from "../../../shared/task-paths";
import { vaultFileText } from "../../../shared/vault-file";
import { parseLocks } from "../locks";

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Joins two lists that began as one. An item stays when both sides have it or
 * when one side added it, and goes when one side took it out. `join` settles
 * an item that both sides changed, also when one of them removed it. The order
 * comes from the side that changed it, and from ours when both did.
 */
function joinLists<Item>(
  base: readonly Item[],
  ours: readonly Item[],
  theirs: readonly Item[],
  keyOf: (item: Item) => string,
  join: (ours: Item, theirs: Item, base?: Item) => Item,
): Item[] {
  const [before, own, other] = [base, ours, theirs].map(
    (list) => new Map(list.map((item) => [keyOf(item), item])),
  );
  const moved = !same(
    [...before.keys()].filter((key) => own.has(key)),
    [...own.keys()].filter((key) => before.has(key)),
  );
  const [first, second] = moved ? [own, other] : [other, own];
  return [...new Set([...first.keys(), ...second.keys()])].flatMap((key) => {
    const [was, a, b] = [before.get(key), own.get(key), other.get(key)];
    if (a !== undefined && b !== undefined) return [join(a, b, was)];
    const left = a ?? b;
    // One side removed it. A change on the other side is worth more.
    return left === undefined || (was !== undefined && same(was, left))
      ? []
      : [left];
  });
}

const joinTexts = (
  base: readonly string[],
  ours: readonly string[],
  theirs: readonly string[],
) =>
  joinLists(
    base,
    ours,
    theirs,
    (text) => text,
    (text) => text,
  ).sort();

/** Each part comes from the side that changed it, and from ours if both did. */
const joinHabit = (ours: Habit, theirs: Habit, base?: Habit): Habit => {
  const from = (key: "name" | "rule" | "archived") =>
    base && same(base[key], ours[key]) ? theirs : ours;
  const { archived } = from("archived");
  return {
    id: ours.id,
    name: from("name").name,
    rule: from("rule").rule,
    ...(archived ? { archived } : {}),
    done: joinTexts(base?.done ?? [], ours.done, theirs.done),
  };
};

/** If both sides changed it, the later answer counts, and then the later day. */
const joinReview = (
  ours: ReviewedNote,
  theirs: ReviewedNote,
  base?: ReviewedNote,
) => {
  if (base && same(base, ours)) return theirs;
  if (base && same(base, theirs)) return ours;
  const age = ({ last = "", due }: ReviewedNote) => `${last} ${due}`;
  return age(theirs) > age(ours) ? theirs : ours;
};

type Merge = (
  base: string | null,
  ours: string | null,
  theirs: string | null,
) => string;

const MERGES: Record<string, Merge> = {
  [LOCKS_FILE]: (...sides) => {
    const [base, ours, theirs] = sides.map((text) =>
      text === null ? [] : parseLocks(text),
    );
    return vaultFileText({ locked: joinTexts(base, ours, theirs) });
  },
  [`${COPPER_DIR}/habits.json`]: (...sides) => {
    const [base, ours, theirs] = sides.map((text) =>
      text === null ? [] : parseHabits(text).habits,
    );
    return vaultFileText({
      version: 1,
      habits: joinLists(base, ours, theirs, ({ id }) => id, joinHabit),
    });
  },
  [`${COPPER_DIR}/review.json`]: (...sides) => {
    const [base, ours, theirs] = sides.map((text) =>
      text === null ? [] : parseReview(text).notes,
    );
    return vaultFileText({
      version: 1,
      notes: joinLists(base, ours, theirs, ({ path }) => path, joinReview).sort(
        (a, b) => (a.path < b.path ? -1 : 1),
      ),
    });
  },
};

/** The history of an issue: one change on each line, oldest first. */
const mergeActivity: Merge = (...sides) => {
  const [base, ours, theirs] = sides.map((text) =>
    (text ?? "").split(/\r?\n/).filter(Boolean),
  );
  const timeOf = (line: string) => {
    try {
      return String(JSON.parse(line).at ?? "");
    } catch {
      return "";
    }
  };
  return joinLists(
    base,
    ours,
    theirs,
    (line) => line,
    (line) => line,
  )
    .map((line) => ({ line, at: timeOf(line) }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    .map(({ line }) => `${line}\n`)
    .join("");
};

function mergeOf(path: string): Merge | undefined {
  // One repository can hold several Vaults, also one inside another.
  const file = path.slice(path.lastIndexOf(`/${COPPER_DIR}/`) + 1);
  if (file.startsWith(`${ACTIVITY_DIR}/`) && file.endsWith(".jsonl"))
    return mergeActivity;
  return Object.hasOwn(MERGES, file) ? MERGES[file] : undefined;
}

/** Whether `mergeData` knows how to join this file. */
export const isJoined = (path: string) => mergeOf(path) !== undefined;

/**
 * Joins one of Copper's own lists that two computers changed. Nobody would
 * look for the other half in a second file. Nothing comes back for notes, and
 * for a list that is damaged on one side.
 */
export function mergeData(
  path: string,
  base: Buffer | null,
  ours: Buffer | null,
  theirs: Buffer | null,
): string | undefined {
  const merge = mergeOf(path);
  try {
    const [a, b, c] = [base, ours, theirs].map(
      (side) => side?.toString("utf8") ?? null,
    );
    return merge?.(a, b, c);
  } catch {
    return undefined;
  }
}
