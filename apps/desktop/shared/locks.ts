import { COPPER_DIR } from "./task-paths";

/** Where a Vault keeps the list of its locked files and folders. */
export const LOCKS_FILE = `${COPPER_DIR}/locks.json`;

const folded = (value: string) => value.normalize("NFC").toLowerCase();
const within = (place: string, folder: string) =>
  `${folded(place)}/`.startsWith(`${folded(folder)}/`);

/** The locked file or folder that a path is, or is in. */
export const lockAround = (
  path: string,
  locked: readonly string[],
): string | undefined => locked.find((lock) => within(path, lock));

/** Locked files and folders below a folder. */
export const locksInside = (
  folder: string,
  locked: readonly string[],
): string[] =>
  locked.filter((lock) => within(lock, folder) && !samePath(lock, folder));

/** Whether two paths name one item, as systems compare names. */
export const samePath = (a: string, b: string) => folded(a) === folded(b);

const nameOf = (path: string) => path.split("/").at(-1) ?? path;

/** Why a file or folder can't change, in words for the user. */
export const lockedMessage = (path: string, lock: string): string =>
  samePath(path, lock)
    ? `“${nameOf(path)}” is locked. Unlock it first.`
    : `“${nameOf(path)}” is in the locked folder “${lock}”. Unlock the folder first.`;

export const holdsLockedMessage = (folder: string, lock: string): string =>
  `“${nameOf(folder)}” holds “${lock}”, which is locked. Unlock it first.`;

/** Names the notes that a change left as they are. */
export function leftLocked(paths: readonly string[]): string {
  if (!paths.length) return "";
  const names = paths.slice(0, 3).map((path) => `“${path}”`);
  const more = paths.length - names.length;
  return `${names.join(", ")}${more ? ` and ${more} more` : ""} ${paths.length === 1 ? "is locked and stays as it is" : "are locked and stay as they are"}.`;
}
