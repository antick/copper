import fs from "node:fs";
import path from "node:path";
import {
  holdsLockedMessage,
  LOCKS_FILE,
  lockAround,
  lockedMessage,
  locksInside,
  samePath,
} from "../../shared/locks";
import { COPPER_DIR } from "../../shared/task-paths";
import { atomicWrite } from "./atomic-write";
import { CopperError } from "./errors";
import {
  isInsideRoot,
  normalizeRelative,
  resolveInVault,
  toPosix,
} from "./path";

/** Also the code of the error, so that callers can tell a lock from a failure. */
export const LOCKED = "locked";

const isCopperData = (relative: string) =>
  relative.split("/").some((part) => part.toLowerCase() === COPPER_DIR);

/** The paths in a list of locks. It throws for one that is damaged. */
export function parseLocks(source: string): string[] {
  const { locked } = JSON.parse(source) as { locked: unknown };
  if (!Array.isArray(locked)) throw new Error("No list");
  const paths = locked.map((item) => {
    if (typeof item !== "string") throw new Error("Not a path");
    return toPosix(normalizeRelative(item));
  });
  // Copper's own data can't be locked, also not by hand.
  return [...new Set(paths)].filter((item) => item && !isCopperData(item));
}

/** The locked files and folders of a Vault. A damaged list stops every change. */
export function readLocks(root: string): string[] {
  let source: string;
  try {
    source = fs.readFileSync(path.join(root, LOCKS_FILE), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  try {
    return parseLocks(source);
  } catch {
    throw CopperError.invalid(
      `locks.json in ${COPPER_DIR} is damaged, so Copper can’t tell what is locked. Fix or remove it first.`,
    );
  }
}

/** The place where a path really is, also when its last parts do not exist. */
function realPlace(absolute: string): string {
  const missing: string[] = [];
  for (let at = path.resolve(absolute); ; at = path.dirname(at)) {
    try {
      return path.join(fs.realpathSync(at), ...missing);
    } catch {
      // A link that leads nowhere is followed to where it points.
      const link = fs.lstatSync(at, { throwIfNoEntry: false });
      if (link?.isSymbolicLink())
        return path.resolve(path.dirname(at), fs.readlinkSync(at), ...missing);
      if (path.dirname(at) === at) return path.resolve(absolute);
      missing.unshift(path.basename(at));
    }
  }
}

/** What the system calls one file, whatever name leads to it. */
function identity(absolute: string): string | undefined {
  try {
    const { dev, ino } = fs.statSync(absolute, { bigint: true });
    // Some network drives have no numbers for their files.
    return ino ? `${dev}:${ino}` : undefined;
  } catch {
    return undefined;
  }
}

/** The path itself and the folders around it, up to the Vault. */
function* upTo(root: string, absolute: string) {
  for (let at = absolute; at !== root; at = path.dirname(at)) {
    yield at;
    if (path.dirname(at) === at) return;
  }
}

const placeIn = (root: string, absolute: string) =>
  toPosix(path.relative(root, absolute));

/**
 * Every Vault around a file that has locks. One Vault can hold another. With
 * kept locks each folder counts, so that a list can't appear in between.
 */
function* vaultsAround(absolute: string) {
  for (let at = path.dirname(absolute); ; at = path.dirname(at)) {
    if (kept || fs.existsSync(path.join(at, LOCKS_FILE))) yield at;
    if (path.dirname(at) === at) return;
  }
}

interface FoundLock {
  root: string;
  /** The path as the message names it. */
  place: string;
  lock: string;
}

/** Locks with the place where each one really is, inside or outside `root`. */
const resolve = (root: string) => {
  const locks = readLocks(root).map((lock) => {
    const absolute = realPlace(path.join(root, lock));
    return { lock, absolute, id: identity(absolute) };
  });
  // The same folder can have other names, such as a short one on Windows.
  const ids = new Map(locks.map(({ id, lock }) => [id, lock]));
  ids.delete(undefined);
  return { locks, ids };
};

let kept: Map<string, ReturnType<typeof resolve>> | undefined;
/**
 * Runs work on many files with one look at the locks, which is slow when there
 * are many of them. Each call of the result uses the same locks. Those of the
 * Vault at `root` are read now, also when it has none yet. The work must not
 * be a promise.
 */
export function sameLocks(root?: string) {
  const own: typeof kept = new Map();
  if (root !== undefined) {
    const real = fs.realpathSync(root);
    own.set(real, resolve(real));
  }
  return <T>(work: () => T): T => {
    const before = kept;
    kept = own;
    try {
      return work();
    } finally {
      kept = before;
    }
  };
}

const resolved = (root: string) => {
  const known = kept?.get(root);
  if (known) return known;
  const locks = resolve(root);
  kept?.set(root, locks);
  return locks;
};

function lockOn(absolute: string): FoundLock | undefined {
  const real = realPlace(absolute);
  for (const root of vaultsAround(real)) {
    const place = placeIn(root, real);
    if (isCopperData(place)) continue;
    const { locks, ids } = resolved(root);
    if (!locks.length) continue;
    const named = locks.find(
      ({ lock, absolute: at }) =>
        lockAround(place, [lock]) ||
        (isInsideRoot(root, at) && lockAround(place, [placeIn(root, at)])),
    );
    const same =
      named?.lock ??
      [...upTo(root, real)]
        .map((at) => ids.get(identity(at)))
        .find((lock) => lock !== undefined);
    if (same) return { root, place, lock: same };
  }
  return undefined;
}

/**
 * Stops a change of a locked file, or of anything in a locked folder. It looks
 * at where the path really is, so no link or other spelling gets around it.
 */
export function assertUnlocked(absolute: string): void {
  const found = lockOn(absolute);
  if (found)
    throw new CopperError(LOCKED, lockedMessage(found.place, found.lock));
}

/** Every Vault with locks in a folder, or the folder itself. */
function* vaultsIn(folder: string): Generator<string> {
  if (fs.existsSync(path.join(folder, LOCKS_FILE))) yield folder;
  let items: fs.Dirent[] = [];
  try {
    items = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    // Nobody can lock what can't be read.
  }
  for (const item of items)
    if (item.isDirectory() && !item.name.startsWith("."))
      yield* vaultsIn(path.join(folder, item.name));
}

/** Stops moving or deleting an item that is locked or holds a locked one. */
export function assertMovable(absolute: string): void {
  assertUnlocked(absolute);
  const real = realPlace(absolute);
  if (!fs.statSync(real, { throwIfNoEntry: false })?.isDirectory()) return;
  for (const root of vaultsIn(real)) {
    const inside = resolved(root).locks.find(({ id }) => id);
    if (inside)
      throw new CopperError(
        LOCKED,
        holdsLockedMessage(
          path.basename(real),
          path.posix.join(placeIn(real, root), inside.lock),
        ),
      );
  }
  const own = identity(real);
  for (const root of vaultsAround(real)) {
    const place = placeIn(root, real);
    if (isCopperData(place)) continue;
    const inside = resolved(root).locks.find(({ lock, absolute: at, id }) => {
      // A lock on a file that is gone does not hold its folder.
      if (!id) return false;
      return (
        locksInside(place, [lock]).length > 0 ||
        isInsideRoot(real, at) ||
        (isInsideRoot(root, at) &&
          own !== undefined &&
          [...upTo(root, at)].some((folder) => identity(folder) === own))
      );
    });
    if (inside)
      throw new CopperError(LOCKED, holdsLockedMessage(place, inside.lock));
  }
}

export const isLockError = (error: unknown): boolean =>
  (error as { code?: unknown } | undefined)?.code === LOCKED;

/** Whether a file of a Vault may not change. A damaged list counts as locked. */
export function isLocked(root: string, relative: string): boolean {
  try {
    assertUnlocked(path.join(fs.realpathSync(root), relative));
    return false;
  } catch {
    return true;
  }
}

/** Locks or unlocks a file or folder and returns the new list. */
export function setLock(
  root: string,
  requested: string,
  locked: boolean,
): string[] {
  const relative = toPosix(normalizeRelative(requested));
  if (!relative) throw CopperError.invalid("The whole Vault can’t be locked");
  const before = readLocks(root);
  let next: string[];
  if (locked) {
    const absolute = resolveInVault(root, relative);
    if (!fs.existsSync(absolute))
      throw CopperError.notFound("Vault item does not exist");
    const base = fs.realpathSync(root);
    const real = placeIn(base, absolute);
    // Notes and folders whose name starts with a dot are never shown.
    if ([relative, real].some((at) => /(?:^|\/)\./.test(at)))
      throw CopperError.invalid(
        "Copper’s own data and hidden files can’t be locked",
      );
    if (isInsideRoot(absolute, realPlace(path.join(base, COPPER_DIR))))
      throw CopperError.invalid("This folder holds Copper’s own data");
    if (before.includes(relative)) return before;
    next = [...before, relative].sort((a, b) => a.localeCompare(b));
  } else {
    // Every name of the item, so that it is really unlocked afterwards.
    const absolute = realPlace(path.join(root, relative));
    const id = identity(absolute);
    next = before.filter((lock) => {
      const at = realPlace(path.join(root, lock));
      return !(
        samePath(lock, relative) ||
        at === absolute ||
        (id && identity(at) === id)
      );
    });
  }
  const file = path.join(root, LOCKS_FILE);
  if (next.length)
    atomicWrite(file, `${JSON.stringify({ locked: next }, null, 2)}\n`);
  else fs.rmSync(file, { force: true });
  return next;
}
