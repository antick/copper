import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import Database from "better-sqlite3";
import type { NoteVersion } from "../../shared/note-version";
import { CopperError } from "./errors";
import { classifyKnownName, isTextKind } from "./files/classification";

/** A version is kept at the start of a stretch of writing, not on each save. */
const STRETCH_MS = 5 * 60_000;
const PER_NOTE = 50;
const MAX_AGE_MS = 90 * 24 * 60 * 60_000;
const MAX_NOTE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 200 * 1024 * 1024;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT NOT NULL,
  saved INTEGER NOT NULL,
  hash TEXT NOT NULL,
  size INTEGER NOT NULL,
  reason TEXT NOT NULL,
  contents BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS versions_path ON versions (path, saved);
`;

export const versionsPathFor = (dataDir: string, vaultId: string) =>
  path.join(dataDir, "vaults", vaultId, "versions.sqlite");

/**
 * Earlier texts of notes, for Vaults with and without Git. They stay in
 * Copper's own data on this computer and never in the Vault.
 */
function open(file: string): Database.Database {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file, { timeout: 2_000 });
  db.pragma("journal_mode = WAL");
  db.exec(SCHEMA);
  return db;
}

function withVersions<T>(file: string, run: (db: Database.Database) => T): T {
  const db = open(file);
  try {
    return run(db);
  } finally {
    db.close();
  }
}

/** Keeps what a note says now, before `next` replaces it. */
export function keepVersion(
  file: string,
  relative: string,
  previous: Buffer,
  next: string,
  now = Date.now(),
  reason: NoteVersion["reason"] = "edit",
): boolean {
  const kind = classifyKnownName(path.posix.basename(relative))?.kind;
  if (kind && !isTextKind(kind)) return false;
  if (!previous.length || previous.length > MAX_NOTE_BYTES) return false;
  const hash = createHash("sha256").update(previous).digest("hex");
  return withVersions(file, (db) => {
    const last = db
      .prepare(
        "SELECT hash, saved FROM versions WHERE path = ? ORDER BY saved DESC, id DESC LIMIT 1",
      )
      .get(relative) as { hash: string; saved: number } | undefined;
    if (last?.hash === hash) return false;
    const muchRemoved = Buffer.byteLength(next) < previous.length / 2;
    if (
      reason === "edit" &&
      last &&
      now - last.saved < STRETCH_MS &&
      !muchRemoved
    )
      return false;
    db.transaction(() => {
      db.prepare(
        "INSERT INTO versions (path, saved, hash, size, reason, contents) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(relative, now, hash, previous.length, reason, gzipSync(previous));
      prune(db, relative, now);
    }).immediate();
    return true;
  });
}

function prune(db: Database.Database, relative: string, now: number) {
  db.prepare("DELETE FROM versions WHERE saved < ?").run(now - MAX_AGE_MS);
  db.prepare(
    `DELETE FROM versions WHERE path = @path AND id NOT IN (
       SELECT id FROM versions WHERE path = @path ORDER BY saved DESC, id DESC LIMIT ${PER_NOTE})`,
  ).run({ path: relative });
  let total = (
    db
      .prepare(
        "SELECT COALESCE(SUM(LENGTH(contents)), 0) AS bytes FROM versions",
      )
      .get() as { bytes: number }
  ).bytes;
  if (total <= MAX_TOTAL_BYTES) return;
  for (const row of db
    .prepare(
      "SELECT id, LENGTH(contents) AS bytes FROM versions ORDER BY saved",
    )
    .all() as { id: number; bytes: number }[]) {
    if (total <= MAX_TOTAL_BYTES) break;
    db.prepare("DELETE FROM versions WHERE id = ?").run(row.id);
    total -= row.bytes;
  }
}

export function listVersions(file: string, relative: string): NoteVersion[] {
  if (!fs.existsSync(file)) return [];
  return withVersions(
    file,
    (db) =>
      db
        .prepare(
          "SELECT id, saved, size, reason FROM versions WHERE path = ? ORDER BY saved DESC, id DESC",
        )
        .all(relative) as NoteVersion[],
  );
}

export function versionBytes(
  file: string,
  relative: string,
  id: number,
): Buffer {
  const row = withVersions(file, (db) =>
    db
      .prepare("SELECT contents FROM versions WHERE id = ? AND path = ?")
      .get(id, relative),
  ) as { contents: Buffer } | undefined;
  if (!row) throw CopperError.notFound("This version no longer exists");
  return gunzipSync(row.contents);
}

/** Versions follow a renamed or moved note, or a folder of them. */
export function moveVersions(file: string, from: string, to: string): void {
  if (from === to || !fs.existsSync(file)) return;
  // SQLite counts an emoji as one letter, and JavaScript as two.
  const after = [...from].length + 1;
  withVersions(file, (db) =>
    db
      .prepare(
        `UPDATE versions SET path = @to || substr(path, @after)
         WHERE path = @from OR substr(path, 1, @after) = @from || '/'`,
      )
      .run({ from, to, after }),
  );
}
