import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { CopperError } from "../errors";

const KEEP_DAYS = 30;
const WAIT_MS = 15_000;

export interface Answered<T> {
  result: T;
  /** The answer of an earlier run with the same key. */
  repeated: boolean;
}

/**
 * Runs one addition at a time across processes. With a key, a repeat gets the
 * first answer. The key is stored before the work, so a run that was cut off
 * can't add the same thing twice.
 */
export function runOnce<T>(
  dataDir: string,
  key: string | undefined,
  request: unknown,
  work: () => T,
): Answered<T> {
  if (key !== undefined && (!key.trim() || key.length > 200))
    throw CopperError.invalid("A key needs 1 to 200 characters");
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, "command-line.db"), {
    timeout: WAIT_MS,
  });
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS requests (
      key TEXT PRIMARY KEY, digest TEXT NOT NULL, result TEXT, created INTEGER NOT NULL)`);
    const digest = createHash("sha256")
      .update(JSON.stringify(request))
      .digest("hex");
    if (key !== undefined) {
      const known = db
        .transaction(() => {
          db.prepare("DELETE FROM requests WHERE created < ?").run(
            Date.now() - KEEP_DAYS * 86_400_000,
          );
          const row = db
            .prepare("SELECT digest, result FROM requests WHERE key = ?")
            .get(key) as { digest: string; result: string | null } | undefined;
          if (!row)
            db.prepare(
              "INSERT INTO requests (key, digest, created) VALUES (?, ?, ?)",
            ).run(key, digest, Date.now());
          return row;
        })
        .immediate();
      if (known) {
        if (known.digest !== digest)
          throw new CopperError(
            "key_reused",
            "This key was used for something else. Use a new key",
          );
        if (known.result === null)
          throw new CopperError(
            "unknown_outcome",
            "An earlier run with this key is still going or was cut off. Check the Vault, then use a new key",
          );
        return { result: JSON.parse(known.result) as T, repeated: true };
      }
    }
    // The open transaction keeps other runs waiting while files are made.
    db.exec("BEGIN IMMEDIATE");
    let result: T;
    try {
      result = work();
    } catch (error) {
      if (db.inTransaction) db.exec("ROLLBACK");
      if (key !== undefined)
        db.prepare("DELETE FROM requests WHERE key = ? AND result IS NULL").run(
          key,
        );
      throw error;
    }
    try {
      if (key !== undefined)
        db.prepare("UPDATE requests SET result = ? WHERE key = ?").run(
          JSON.stringify(result),
          key,
        );
      db.exec("COMMIT");
    } catch {
      // The addition is made, so this run succeeded. The key stays without an
      // answer, and a repeat stops instead of adding it again.
      if (db.inTransaction) db.exec("ROLLBACK");
    }
    return { result, repeated: false };
  } finally {
    db.close();
  }
}
