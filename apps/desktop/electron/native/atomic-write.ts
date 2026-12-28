import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { CopperError } from "./errors";
import { assertUnlocked } from "./locks";

/** Permissions of a new file before the user's umask, as any other app has them. */
const NEW_FILE = 0o666;
/** Only the owner may read it. For keys and sign-ins. */
export const PRIVATE_FILE = 0o600;

/**
 * Replaces a file in one step, so a failed write leaves the old text. The file
 * keeps its permissions and, where the system allows it, its group. A link
 * stays a link: the file behind it is written. A locked file is refused.
 */
export function atomicWrite(
  filePath: string,
  contents: string | Uint8Array,
  beforeReplace?: () => void,
  mode?: number,
): void {
  assertUnlocked(filePath);
  const target = fs.lstatSync(filePath, { throwIfNoEntry: false });
  if (target?.isSymbolicLink()) filePath = fs.realpathSync(filePath);
  const before = target && fs.statSync(filePath, { throwIfNoEntry: false });
  const parent = path.dirname(filePath);
  if (!parent || parent === ".") {
    throw CopperError.invalid("Cannot write a file without a parent directory");
  }
  fs.mkdirSync(parent, { recursive: true });
  const base = path.basename(filePath) || "note.md";
  const tempPath = path.join(parent, `.${base}.${randomUUID()}.copper-tmp`);
  let created = false;
  try {
    // An existing file may be private, so the copy starts that way too.
    const handle = fs.openSync(
      tempPath,
      "wx",
      before || mode ? PRIVATE_FILE : NEW_FILE,
    );
    created = true;
    try {
      fs.writeFileSync(handle, contents, "utf8");
      if (before) keepOwnership(handle, before);
      const kept = mode ?? before?.mode;
      if (kept !== undefined) fs.fchmodSync(handle, kept & 0o7777);
      fs.fsyncSync(handle);
    } finally {
      fs.closeSync(handle);
    }
    beforeReplace?.();
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    try {
      if (created) fs.unlinkSync(tempPath);
    } catch {
      // temp may not exist
    }
    throw error instanceof CopperError ? error : CopperError.io(String(error));
  }
}

function keepOwnership(handle: number, before: fs.Stats) {
  const own = fs.fstatSync(handle);
  if (own.uid === before.uid && own.gid === before.gid) return;
  try {
    fs.fchownSync(handle, own.uid, before.gid);
  } catch {
    // Only a member of the group may set it.
  }
}
