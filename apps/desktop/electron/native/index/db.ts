import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { applySchema, INDEX_SCHEMA_VERSION, schemaVersion } from "./schema";

function discardIndex(dbPath: string): void {
  try {
    fs.unlinkSync(dbPath);
  } catch {
    // Missing or already removed.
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

export function openIndex(
  dbPath: string,
  { timeout = 5000 } = {},
): Database.Database {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  if (fs.existsSync(dbPath)) {
    let existing: Database.Database | undefined;
    try {
      existing = new Database(dbPath, { timeout });
      // The version is set last, so the tables are there. Applying them again
      // would wait for any other process that writes.
      if (schemaVersion(existing) === INDEX_SCHEMA_VERSION) return existing;
      existing.close();
    } catch (error) {
      existing?.close();
      // It is in use, not damaged. Deleting it would break the other process.
      if (isIndexBusy(error)) throw error;
      // Corrupt or unreadable; rebuild below.
    }
    discardIndex(dbPath);
  }
  const db = new Database(dbPath);
  applySchema(db);
  return db;
}

export function indexPathFor(appData: string, vaultId: string): string {
  return path.join(appData, "vaults", vaultId, "index.db");
}
