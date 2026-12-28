import {
  holdsLockedMessage,
  lockAround,
  lockedMessage,
  locksInside,
} from "../../shared/locks";

export const PREVIEW_LOCK_UNHANDLED = Symbol("preview-lock-unhandled");

/** Commands that change the file or folder in `path`. */
const CHANGES = new Set([
  "save_file",
  "create_file",
  "create_folder",
  "trash_path",
  "archive_file",
  "update_properties",
  "move_note_property",
  "change_note_todo",
  "note_todo_to_issue",
]);

let locks: string[] = [];
export const previewLocks = (): readonly string[] => locks;

function refuse(path: string, whole = false) {
  const lock = lockAround(path, locks);
  if (lock)
    throw Object.assign(new Error(lockedMessage(path, lock)), {
      code: "locked",
    });
  const [inside] = whole ? locksInside(path, locks) : [];
  if (inside)
    throw Object.assign(new Error(holdsLockedMessage(path, inside)), {
      code: "locked",
    });
}

/** Keeps the locks of the browser preview, and refuses what they stop. */
export function dispatchPreviewLock(
  command: string,
  args: Record<string, unknown>,
): unknown {
  const path = String(args.path ?? "");
  if (command === "list_locks") return locks;
  if (command === "set_lock") {
    locks = locks.filter((lock) => lock !== path);
    if (args.locked === true) locks = [...locks, path].sort();
    return locks;
  }
  if (command === "preview_rename" || command === "rename_path") {
    refuse(String(args.from), true);
    refuse(String(args.to));
  } else if (command === "restore_file") refuse(path.replace(/^Archive\//, ""));
  else if (CHANGES.has(command)) refuse(path, command === "trash_path");
  return PREVIEW_LOCK_UNHANDLED;
}
