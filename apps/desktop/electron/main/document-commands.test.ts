import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { validateInvocation } from "../../src/lib/copper/command-contract";
import {
  archiveFile,
  createFile,
  readFile,
  saveFile,
} from "../native/files/service";
import { indexPathFor } from "../native/index/db";
import { indexVault } from "../native/index/indexer";
import { createIssue } from "../native/tasks/service";
import { VaultManager } from "../native/vaults";
import { handleCommand } from "./handlers";
import { appState } from "./state";

vi.mock("electron", () => ({ app: {}, dialog: {} }));
// A busy index gives up at once instead of after five seconds.
vi.mock("../native/index/db", async (original) => {
  const real = await original<typeof import("../native/index/db")>();
  return {
    ...real,
    openIndex: (file: string) => real.openIndex(file, { timeout: 20 }),
  };
});
let root: string;
let vaultId: string;
let parent: string;
beforeEach(() => {
  parent = fs.mkdtempSync(path.join(os.tmpdir(), "copper-command-"));
  root = path.join(parent, "vault");
  fs.mkdirSync(root);
  appState.dataDir = path.join(parent, "data");
  appState.configDir = appState.dataDir;
  appState.vaults = new VaultManager(appState.dataDir);
  appState.vaults.grantSelection(root);
  vaultId = appState.vaults.openVault(root).id;
});
afterEach(() => {
  appState.vaults = null;
  fs.rmSync(parent, { recursive: true, force: true });
});
function invoke(command: string, args: Record<string, unknown>) {
  return handleCommand(
    command,
    validateInvocation(command, { vaultId, ...args }),
  );
}
it("routes guarded saves and rejects writes based on an old disk version", async () => {
  createFile(root, "Note.md", "Original");
  const [, rev] = readFile(root, "Note.md");
  saveFile(root, "Note.md", "External");
  await expect(
    invoke("save_file", {
      path: "Note.md",
      contents: "Draft",
      expectedHash: rev.hash,
    }),
  ).rejects.toMatchObject({ code: "conflict" });
  expect(readFile(root, "Note.md")[0]).toBe("External");
});
it("only accepts property patches and keeps the current saved body", async () => {
  createFile(root, "Note.md", "---\nstatus: todo\n---\nLatest body");
  const result = (await invoke("update_properties", {
    path: "Note.md",
    values: { status: "done" },
  })) as [string, { hash: string }];
  expect(result[0]).toContain("Latest body");
  expect(result[0]).toContain("status: done");
  expect(result[1].hash).toBe(readFile(root, "Note.md")[1].hash);
  expect(() =>
    validateInvocation("update_properties", {
      vaultId,
      path: "Note.md",
      properties: { raw: "", body: "Old body", values: {} },
    }),
  ).toThrow();
});
it("exposes archived issues only through the explicit optional bridge flag", async () => {
  const db = indexPathFor(appState.dataDir, vaultId);
  indexVault(db, root);
  const issue = createIssue(root, db, { title: "Recover me" });
  archiveFile(root, issue.path);
  indexVault(db, root);
  expect(await invoke("list_issues", {})).toEqual([]);
  expect(await invoke("list_issues", { includeArchived: true })).toEqual([
    expect.objectContaining({ id: issue.id }),
  ]);
  expect(() =>
    validateInvocation("list_issues", { vaultId, includeArchived: "true" }),
  ).toThrow();
});
it("reports saved to-dos and links as saved while the index is busy", async () => {
  createFile(root, "Plan.md", "- [ ] Call Sam\n");
  createFile(root, "Log.md", "See the Plan today\n");
  const db = indexPathFor(appState.dataDir, vaultId);
  indexVault(db, root);
  const other = new Database(db);
  other.exec("BEGIN IMMEDIATE");
  await invoke("change_note_todo", {
    path: "Plan.md",
    line: 1,
    raw: "- [ ] Call Sam",
    change: { done: true },
  });
  expect(readFile(root, "Plan.md")[0]).toBe("- [x] Call Sam\n");
  expect(
    await invoke("link_mentions", { path: "Plan.md", sources: ["Log.md"] }),
  ).toMatchObject({ linked: ["Log.md"] });
  expect(readFile(root, "Log.md")[0]).toContain("[[Plan]]");
  other.exec("ROLLBACK");
  other.close();
  // The next scan finds what was missed.
  expect(indexVault(db, root)).toBe(2);
});
it("reports comments and task changes as saved while the index is busy", async () => {
  const db = indexPathFor(appState.dataDir, vaultId);
  indexVault(db, root);
  const issue = createIssue(root, db, { title: "Call Sam" });
  const other = new Database(db);
  other.exec("BEGIN IMMEDIATE");
  expect(
    await invoke("add_issue_comment", { id: issue.id, body: "Hello" }),
  ).toMatchObject({ comments: [{ body: "Hello" }] });
  expect(
    await invoke("update_issue", {
      id: issue.id,
      due: "2027-01-01",
    }),
  ).toMatchObject({ due: "2027-01-01" });
  expect(await invoke("create_project", { name: "Garden" })).toMatchObject({
    id: "garden",
  });
  expect(
    await invoke("update_project", {
      id: "garden",
      target: "2027-02-01",
    }),
  ).toMatchObject({ target: "2027-02-01" });
  // The index does not have the first one yet.
  expect(await invoke("create_project", { name: "Garden" })).toMatchObject({
    id: "garden-2",
  });
  other.exec("ROLLBACK");
  other.close();
});
