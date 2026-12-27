import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { openIndex } from "./db";
import { INDEX_SCHEMA_VERSION, schemaVersion } from "./schema";

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("openIndex", () => {
  it.each([1, 15, 16, 17, 18, 19, 20])(
    "rebuilds an outdated version %i index",
    (version) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-db-"));
      temps.push(dir);
      const dbPath = path.join(dir, "index.db");
      const stale = new Database(dbPath);
      stale.exec("CREATE TABLE leftover (id INTEGER)");
      stale.pragma(`user_version = ${version}`);
      stale.close();
      const db = openIndex(dbPath);
      expect(schemaVersion(db)).toBe(INDEX_SCHEMA_VERSION);
      const leftover = db
        .prepare(
          "SELECT count(*) as n FROM sqlite_master WHERE name = 'leftover'",
        )
        .get() as { n: number };
      expect(leftover.n).toBe(0);
      db.close();
    },
  );

  it("keeps an index that another process uses", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-db-"));
    temps.push(dir);
    const dbPath = path.join(dir, "index.db");
    const other = openIndex(dbPath);
    other.exec("BEGIN IMMEDIATE");
    // Reading works while the other process writes.
    openIndex(dbPath).close();
    other.exec("ROLLBACK");
    other.pragma("locking_mode = EXCLUSIVE");
    other.exec("BEGIN EXCLUSIVE; CREATE TABLE mine (id)");
    expect(() => openIndex(dbPath, { timeout: 20 })).toThrow("locked");
    other.exec("COMMIT");
    other.close();
    const db = openIndex(dbPath);
    expect(db.prepare("SELECT count(*) AS n FROM mine").get()).toEqual({
      n: 0,
    });
    db.close();
  });

  it("creates task and Journal tables at the current schema version", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-db-tasks-"));
    temps.push(dir);
    const db = openIndex(path.join(dir, "index.db"));
    const names = (
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
        )
        .all() as Array<{ name: string }>
    ).map((row) => row.name);
    // Another number builds the index of every user again.
    expect(INDEX_SCHEMA_VERSION).toBe(23);
    expect(schemaVersion(db)).toBe(INDEX_SCHEMA_VERSION);
    expect(names).toEqual(
      expect.arrayContaining([
        "tasks",
        "task_labels",
        "task_links",
        "journal_read_errors",
        "journal_entries",
        "journal_tags",
      ]),
    );
    db.close();
  });
});
