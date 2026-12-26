import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { indexVault } from "../index/indexer";
import { creationLockPath } from "./creation-lock";
import { createIssue } from "./service";

/** Holds the lock, adds an issue file of its own a little later and leaves. */
const OTHER = `
const [sqlite, lock, file] = process.argv.slice(1);
const db = new (require(sqlite))(lock);
db.exec("BEGIN IMMEDIATE");
process.stdout.write("ready");
setTimeout(() => {
  require("node:fs").writeFileSync(file, "---\\ntype: issue\\nid: ISSUE-1\\n---\\n# Other\\n");
  process.exit();
}, 300);`;

it("waits for another process before it picks an id", async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "copper-lock-"));
  const root = path.join(parent, "Vault");
  const issues = path.join(root, ".copper/tasks/issues");
  fs.mkdirSync(issues, { recursive: true });
  const db = path.join(parent, "index.db");
  indexVault(db, root);
  const other = spawn(process.execPath, [
    "-e",
    OTHER,
    createRequire(import.meta.url).resolve("better-sqlite3"),
    creationLockPath(db),
    path.join(issues, "ISSUE-1-other.md"),
  ]);
  try {
    await once(other.stdout, "data");
    expect(createIssue(root, db, { title: "Mine" }).id).toBe("ISSUE-2");
  } finally {
    other.kill();
    fs.rmSync(parent, { recursive: true, force: true });
  }
});
