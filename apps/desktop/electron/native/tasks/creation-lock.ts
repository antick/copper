import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { CopperError } from "../errors";
import { isIndexBusy } from "../index/db";

const WAIT_MS = 5000;

/** An empty database beside the index. Only its lock is used. */
export const creationLockPath = (dbPath: string) => `${dbPath}.new-task`;

/**
 * Lets one process at a time pick an id and write the file that has it. The
 * app and the command line can both add issues to a Vault. The system drops
 * the lock when a process ends.
 */
export function withCreationLock<T>(dbPath: string, work: () => T): T {
  const file = creationLockPath(dbPath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lock = new Database(file, { timeout: WAIT_MS });
  try {
    try {
      lock.exec("BEGIN IMMEDIATE");
    } catch (error) {
      if (!isIndexBusy(error)) throw error;
      throw CopperError.io(
        "Another Copper process is adding something. Try again in a moment",
      );
    }
    return work();
  } finally {
    lock.close();
  }
}
