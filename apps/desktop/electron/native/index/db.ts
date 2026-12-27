import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { applySchema, INDEX_SCHEMA_VERSION, schemaVersion } from "./schema";

/** Removes an index and the files that SQLite keeps beside it. */
function discardIndex(dbPath: string): void {
  for (const end of ["", "-wal", "-shm"]) {
    try {
      fs.unlinkSync(`${dbPath}${end}`);
    } catch {
      // Missing or already removed.
    }
  }
}

/** Whether another process, such as the command line, is writing. */
export function isIndexBusy(error: unknown): boolean {
  return /^SQLITE_(?:BUSY|LOCKED)/.test(
    String((error as { code?: unknown } | null)?.code),
  );
}

/** Whether there is an index that `openIndex` would not start again. */
export function isIndexReady(dbPath: string): boolean {
  if (!fs.existsSync(dbPath)) return false;
  let db: Database.Database | undefined;
  try {
    db = new Database(dbPath, { readonly: true });
    return schemaVersion(db) === INDEX_SCHEMA_VERSION;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

/** Opens the index when it is complete and has the current version. */
function openReady(
  dbPath: string,
  timeout: number,
): Database.Database | undefined {
  if (!fs.existsSync(dbPath)) return undefined;
  let db: Database.Database | undefined;
  try {
    db = new Database(dbPath, { timeout });
    if (schemaVersion(db) === INDEX_SCHEMA_VERSION) return db;
    db.close();
  } catch (error) {
    db?.close();
    // It is in use, not damaged. Deleting it would break the other process.
    if (isIndexBusy(error)) throw error;
    // Corrupt or unreadable; build it again.
  }
  return undefined;
}

/** An empty database beside the index. Only its lock is used. */
export const buildLockPath = (dbPath: string) => `${dbPath}.build`;

export function openIndex(
  dbPath: string,
  { timeout = 5000 } = {},
): Database.Database {
  const ready = openReady(dbPath, timeout);
  if (ready) return ready;
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const lock = new Database(buildLockPath(dbPath), { timeout });
  try {
    lock.exec("BEGIN IMMEDIATE");
    // Another process can have built it during the wait.
    const built = openReady(dbPath, timeout);
    if (built) return built;
    // Built beside its place, so no process ever sees a part of it.
    const next = `${dbPath}.new`;
    discardIndex(next);
    const db = new Database(next);
    try {
      applySchema(db);
    } finally {
      db.close();
    }
    discardIndex(dbPath);
    fs.renameSync(next, dbPath);
    return new Database(dbPath, { timeout });
  } finally {
    lock.close();
  }
}

export function indexPathFor(appData: string, vaultId: string): string {
  return path.join(appData, "vaults", vaultId, "index.db");
}
