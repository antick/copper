import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { VaultAssistant } from "../../shared/vault-assistant";
import { validateInvocation } from "../../src/lib/copper/command-contract";
import {
  excludedBy,
  readVaultAssistant,
  writeVaultAssistant,
} from "../native/assistant/exclusions";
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

const protect = (rules: Partial<VaultAssistant>) =>
  writeVaultAssistant(root, rules);
const isKept = (note: string) =>
  excludedBy(root, note, readVaultAssistant(root)) !== undefined;

it("keeps a renamed folder from AI, also after undo and in Archive", async () => {
  createFile(root, "Work/Private/a.md", "secret");
  createFile(root, "Work/open.md", "open");
  protect({
    folders: ["work/private"],
    readOnly: ["Work", "Elsewhere"],
    styleNote: "Work/Private/a.md",
  });
  const move = async (from: string, to: string) => {
    const { review } = (await invoke("preview_rename", { from, to })) as {
      review: string;
    };
    return (await invoke("rename_path", { from, to, review })) as {
      undo: string;
    };
  };
  await move("Work/Private", "Work/Personal");
  expect(isKept("Work/Personal/a.md")).toBe(true);
  const { undo } = await move("Work", "Job");
  expect(readVaultAssistant(root)).toEqual({
    folders: ["Job/Personal"],
    readOnly: ["Job", "Elsewhere"],
    tags: [],
    styleNote: "Job/Personal/a.md",
  });
  await invoke("rename_path", { from: "Job", to: "Work", undo });
  expect(isKept("Work/Personal/a.md")).toBe(true);
  expect(isKept("Work/open.md")).toBe(false);
  const archived = await invoke("archive_file", { path: "Work/Personal/a.md" });
  expect(isKept(String(archived))).toBe(true);
  // It stays in Archive under the old name of the folder.
  createFile(root, "Work/Personal/b.md", "secret");
  await move("Work/Personal", "Diary");
  expect(isKept("Diary/b.md")).toBe(true);
  expect(isKept(String(archived))).toBe(true);
});

it("renames nothing when the rules for AI can't be saved", async () => {
  createFile(root, "Private/a.md", "secret");
  protect({ folders: ["Private"] });
  const save = vi.spyOn(fs, "renameSync").mockImplementationOnce(() => {
    throw new Error("The disk is full");
  });
  await expect(
    invoke("rename_path", { from: "Private", to: "Personal" }),
  ).rejects.toThrow("The disk is full");
  save.mockRestore();
  expect(fs.existsSync(path.join(root, "Private/a.md"))).toBe(true);
  expect(isKept("Private/a.md")).toBe(true);
  // A rename that fails leaves the rules as they were.
  createFile(root, "Taken/b.md", "b");
  await expect(
    invoke("rename_path", { from: "Private", to: "Taken" }),
  ).rejects.toThrow("already exists");
  expect(readVaultAssistant(root).folders).toEqual(["Private"]);
});

it("keeps a renamed tag from AI", async () => {
  createFile(root, "a.md", "#health/teeth");
  createFile(root, "b.md", "#home");
  protect({ tags: ["health"] });
  indexVault(indexPathFor(appState.dataDir, vaultId), root);
  await invoke("rename_tag", { from: "health/teeth", to: "dentist" });
  expect(isKept("a.md")).toBe(true);
  await invoke("rename_tag", { from: "dentist", to: "Smile" });
  expect(readFile(root, "a.md")[0]).toBe("#Smile");
  expect(isKept("a.md")).toBe(true);
  expect(isKept("b.md")).toBe(false);
  // A rename to a name that is no tag changes no rule.
  const rules = readVaultAssistant(root);
  await expect(
    invoke("rename_tag", { from: "Smile", to: "12" }),
  ).rejects.toThrow("A tag has");
  expect(readVaultAssistant(root)).toEqual(rules);
});

it("keeps the schedule of a note through a rename, its undo, Archive and a move of its folder", async () => {
  createFile(root, "Ideas/Ask.md", "Ask well");
  const load = async () =>
    (await invoke("load_review", {})) as {
      data: { notes: { path: string; days: number }[] };
      revision: string;
    };
  const { revision } = await load();
  await invoke("save_review", {
    raw: '{"version":1,"notes":[{"path":"Ideas/Ask.md","due":"2026-12-28","days":4}]}',
    revision,
  });
  const places = async () =>
    (await load()).data.notes.map(({ path: at, days }) => [at, days]);
  const rename = (from: string, to: string, undo?: string) =>
    invoke("rename_path", { from, to, ...(undo ? { undo } : {}) });
  const { review } = (await invoke("preview_rename", {
    from: "Ideas/Ask.md",
    to: "Ideas/Questions.md",
  })) as { review: string };
  const { undo } = (await invoke("rename_path", {
    from: "Ideas/Ask.md",
    to: "Ideas/Questions.md",
    review,
  })) as { undo: string };
  expect(await places()).toEqual([["Ideas/Questions.md", 4]]);
  await rename("Ideas/Questions.md", "Ideas/Ask.md", undo);
  expect(await places()).toEqual([["Ideas/Ask.md", 4]]);
  await invoke("archive_file", { path: "Ideas/Ask.md" });
  expect(await places()).toEqual([["Archive/Ideas/Ask.md", 4]]);
  await invoke("restore_file", { path: "Archive/Ideas/Ask.md" });
  await rename("Ideas", "Thoughts");
  expect(await places()).toEqual([["Thoughts/Ask.md", 4]]);
});
it("keeps the schedule of a PDF's note that comes back from Archive", async () => {
  fs.writeFileSync(path.join(root, "p.pdf"), "%PDF-1.4");
  const create = () =>
    invoke("create_library_note", { path: "p.pdf" }) as Promise<{
      notePath: string;
      restoredFrom?: string;
    }>;
  const { notePath } = await create();
  const load = async () =>
    (await invoke("load_review", {})) as {
      data: { notes: { path: string }[] };
      revision: string;
    };
  await invoke("save_review", {
    raw: `{"version":1,"notes":[{"path":"${notePath}","due":"2026-12-28","days":4}]}`,
    revision: (await load()).revision,
  });
  await invoke("archive_file", { path: notePath });
  indexVault(indexPathFor(appState.dataDir, vaultId), root);
  expect((await create()).restoredFrom).toBe(`Archive/${notePath}`);
  expect((await load()).data.notes.map(({ path: at }) => at)).toEqual([
    notePath,
  ]);
});

it("checks the review and the habits before they are written", async () => {
  const { revision } = (await invoke("load_habits", {})) as {
    revision: string;
  };
  const raw = '{"version":1,"habits":[]}';
  expect(() =>
    validateInvocation("save_habits", { vaultId, raw, revision: "old" }),
  ).toThrow();
  expect(() =>
    validateInvocation("save_habits", { vaultId, raw, revision, force: true }),
  ).toThrow();
  await expect(
    invoke("save_habits", { raw: '{"version":1}', revision }),
  ).rejects.toThrow();
  await invoke("save_habits", { raw, revision });
  await expect(invoke("save_habits", { raw, revision })).rejects.toMatchObject({
    code: "vault_file_changed",
  });
  expect(fs.readFileSync(path.join(root, ".copper/habits.json"), "utf8")).toBe(
    raw,
  );
});

it("locks and unlocks through commands, and refuses every change meanwhile", async () => {
  createFile(root, "Lease.md", "- [ ] sign\n");
  createFile(root, "Data/a.csv", "a\n");
  expect(await invoke("set_lock", { path: "Lease.md", locked: true })).toEqual([
    "Lease.md",
  ]);
  await invoke("set_lock", { path: "Data", locked: true });
  expect(await invoke("list_locks", {})).toEqual(["Data", "Lease.md"]);
  const refused = expect.objectContaining({ code: "locked" });
  for (const [command, args] of Object.entries({
    save_file: { path: "Lease.md", contents: "x" },
    create_file: { path: "Data/b.csv" },
    create_folder: { path: "Data/New" },
    duplicate_file: { path: "Data/a.csv" },
    trash_path: { path: "Lease.md" },
    archive_file: { path: "Lease.md" },
    preview_rename: { from: "Lease.md", to: "x.md" },
    rename_path: { from: "Data", to: "Other" },
    update_properties: { path: "Lease.md", values: { a: 1 } },
    move_note_property: { path: "Lease.md", name: "status", value: "done" },
    change_note_todo: {
      path: "Lease.md",
      line: 1,
      raw: "- [ ] sign",
      change: { done: true },
    },
  }))
    await expect(invoke(command, args), command).rejects.toEqual(refused);
  expect(readFile(root, "Lease.md")[0]).toBe("- [ ] sign\n");
  await invoke("set_lock", { path: "Lease.md", locked: false });
  await invoke("save_file", { path: "Lease.md", contents: "signed" });
});

it("does not lock a place while a recording still grows there", async () => {
  const sound = Buffer.concat([
    Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
    Buffer.alloc(20),
  ]).toString("base64");
  const path = await invoke("start_recording", {
    attachmentFolder: "attachments",
    name: "Talk",
    data: sound,
  });
  await expect(
    invoke("set_lock", { path: "attachments", locked: true }),
  ).rejects.toThrow(/recording/);
  await invoke("end_recording", { path, keep: true });
  await invoke("set_lock", { path: "attachments", locked: true });
});
