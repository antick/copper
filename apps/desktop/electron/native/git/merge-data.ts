import { type Habit, parseHabits } from "../../../shared/habits";
import { LOCKS_FILE } from "../../../shared/locks";
import { parseReview, type ReviewedNote } from "../../../shared/note-review";
import { ACTIVITY_DIR, COPPER_DIR } from "../../../shared/task-paths";
import { vaultFileText } from "../../../shared/vault-file";
import { parseLocks } from "../locks";

export const REVIEW_FILE = `${COPPER_DIR}/review.json`;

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

/**
 * Names that differ only in their numbers, such as those of two days. Notes of
 * one template look like a rename to Git when one goes and the next one comes.
 */
function inOneSeries(from: string, to: string): boolean {
  const [one, two] = [from, to].map((file) => file.split("/").at(-1) ?? "");
  return one !== two && one.replace(/\d+/g, "0") === two.replace(/\d+/g, "0");
}

/**
 * Gives a note its new name in the lists of the other side, so that a rename
 * on one computer and an answer on the other one meet. Git knows most renames.
 * Any other renamed note has the same schedule. Without an answer yet, or with
 * several of them, it also needs the same file name.
 */
function followRenames(
  base: readonly ReviewedNote[],
  moved: readonly ReviewedNote[],
  other: readonly ReviewedNote[],
  known: ReadonlyMap<string, string>,
): [base: ReviewedNote[], other: ReviewedNote[]] {
  const without = (list: readonly ReviewedNote[], from: typeof list) =>
    list.filter(({ path }) => !from.some((note) => note.path === path));
  const gone = without(base, moved);
  const added = without(without(moved, base), other);
  const nameOf = ({ path }: ReviewedNote) => path.split("/").at(-1);
  const match = (note: ReviewedNote, list: readonly ReviewedNote[]) => {
    const alike = list.filter((one) => same({ ...one, path: note.path }, note));
    const named = alike.filter((one) => nameOf(one) === nameOf(note));
    // All notes added on one day have the same schedule before an answer.
    const found = named.length || !note.last ? named : alike;
    return found.length === 1 ? found[0] : undefined;
  };
  const names = new Map(
    gone.flatMap((old) => {
      const now = added.find((note) => note.path === known.get(old.path));
      // Git also pairs a deleted note with a new one that is alike. A rename
      // keeps the schedule until the next answer.
      return now && (now.last || same({ ...now, path: old.path }, old))
        ? [[old.path, now.path]]
        : [];
    }),
  );
  // The other side can have added a note before it knew the new name.
  for (const { path } of without(other, base)) {
    const now = known.get(path);
    if (
      now &&
      !inOneSeries(path, now) &&
      ![...moved, ...other].some((note) => note.path === now)
    )
      names.set(path, now);
  }
  const taken = new Set(names.values());
  const lost = gone.filter(({ path }) => !names.has(path));
  const free = added.filter(({ path }) => !taken.has(path));
  for (const note of lost) {
    const now = match(note, free);
    if (now && match(now, lost) === note) names.set(note.path, now.path);
  }
  const [first, second] = [base, other].map((list) =>
    list.map((note) => ({ ...note, path: names.get(note.path) ?? note.path })),
  );
  return [first, second];
}

/** What Git found on one side, as paths of the Vault. */
export interface Moves {
  /** The new names of files, by the old ones. */
  names: ReadonlyMap<string, string>;
  /** All files of this side. */
  files: readonly string[];
  /** All files of the last shared version. */
  before: readonly string[];
}
export interface Renames {
  ours: Moves;
  theirs: Moves;
}
const NO_MOVES: Moves = { names: new Map(), files: [], before: [] };
const NO_RENAMES: Renames = { ours: NO_MOVES, theirs: NO_MOVES };

/**
 * Where a locked item is on the side that renamed it. A folder has a new name
 * when all its files moved to one new place. Else its files are locked there.
 */
function placesAfter(place: string, { names, files, before }: Moves): string[] {
  const now = names.get(place);
  if (now !== undefined) return [now];
  const inside = `${place}/`;
  const moved = [...names].filter(([from]) => from.startsWith(inside));
  if (!moved.length || files.some((file) => file.startsWith(inside)))
    return [place];
  const folders = new Set(
    moved.map(([from, to]) => {
      const rest = from.slice(place.length);
      return to.endsWith(rest) ? to.slice(0, -rest.length) : "";
    }),
  );
  const [folder] = folders;
  // A folder that was there before has files that nobody locked.
  return folders.size === 1 &&
    folder &&
    !before.some((file) => file.startsWith(`${folder}/`))
    ? [folder]
    : moved.map(([, to]) => to);
}

/** Gives locks that the other side does not have the names from there. */
const followMoves = (
  locks: readonly string[],
  other: readonly string[],
  moves: Moves,
) =>
  locks.flatMap((place) =>
    other.includes(place) ? [place] : placesAfter(place, moves),
  );

type Merge = (
  /** The last shared version, ours and theirs. */
  sides: readonly (string | null)[],
  renames: Renames,
) => string;

const MERGES: Record<string, Merge> = {
  [LOCKS_FILE]: (sides, renames) => {
    const [base, ours, theirs] = sides.map((text) =>
      text === null ? [] : parseLocks(text),
    );
    const before = followMoves(
      followMoves(base, theirs, renames.theirs),
      ours,
      renames.ours,
    );
    return vaultFileText({
      locked: joinTexts(
        before,
        followMoves(ours, theirs, renames.theirs),
        followMoves(theirs, ours, renames.ours),
      ),
    });
  },
  [`${COPPER_DIR}/habits.json`]: (sides) => {
    const [base, ours, theirs] = sides.map((text) =>
      text === null ? [] : parseHabits(text).habits,
    );
    return vaultFileText({
      version: 1,
      habits: joinLists(base, ours, theirs, ({ id }) => id, joinHabit),
    });
  },
  [REVIEW_FILE]: (sides, renames) => {
    let [base, ours, theirs] = sides.map((text) =>
      text === null ? [] : parseReview(text).notes,
    );
    [base, theirs] = followRenames(base, ours, theirs, renames.ours.names);
    [base, ours] = followRenames(base, theirs, ours, renames.theirs.names);
    return vaultFileText({
      version: 1,
      notes: joinLists(base, ours, theirs, ({ path }) => path, joinReview).sort(
        (a, b) => (a.path < b.path ? -1 : 1),
      ),
    });
  },
};

/** The history of an issue: one change on each line, oldest first. */
const mergeActivity: Merge = (sides) => {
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
  renames = NO_RENAMES,
): string | undefined {
  const merge = mergeOf(path);
  try {
    const sides = [base, ours, theirs].map(
      (side) => side?.toString("utf8") ?? null,
    );
    return merge?.(sides, renames);
  } catch {
    return undefined;
  }
}
