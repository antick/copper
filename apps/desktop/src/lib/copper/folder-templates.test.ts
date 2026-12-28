import { expect, it } from "vitest";
import { validateInvocation } from "./command-contract";
import {
  normalizeFolderTemplates,
  renameFolderTemplates,
  templateFolder,
} from "./folder-templates";
import { normalizeVaultSession } from "./settings";

it("finds the nearest folder with a template", () => {
  const templates = { Work: "T/a.md", "Work/Meetings": "T/b.md" };
  expect(templateFolder(templates, "Work/Meetings/2026")).toBe("Work/Meetings");
  expect(templateFolder(templates, "Work/Other")).toBe("Work");
  expect(templateFolder(templates, "Workshop")).toBeUndefined();
  expect(templateFolder(templates, "constructor")).toBeUndefined();
  expect(templateFolder(templates, "")).toBeUndefined();
});

it("follows renamed folders and templates, and nothing with a similar name", () => {
  const templates = { "A/B": "T/x.md", AB: "T2/x.md" };
  expect(renameFolderTemplates(templates, "A", "C")).toEqual({
    "C/B": "T/x.md",
    AB: "T2/x.md",
  });
  expect(renameFolderTemplates(templates, "T", "Forms")).toEqual({
    "A/B": "Forms/x.md",
    AB: "T2/x.md",
  });
});

it("gives a renamed folder its own template, not that of a deleted one", () => {
  const old = { New: "T/old.md", "New/Sub": "T/old.md" };
  const own = { Old: "T/own.md" };
  for (const templates of [
    { ...old, ...own },
    { ...own, ...old },
  ])
    expect(renameFolderTemplates(templates, "Old", "New")).toEqual({
      New: "T/own.md",
    });
});

it("keeps only well-formed choices of a stored session", () => {
  const stored = JSON.parse(
    '{"A":"T/a.md","B":3,"":"T/a.md","C":"","__proto__":"T/a.md"}',
  );
  expect(normalizeFolderTemplates(stored)).toEqual({ A: "T/a.md" });
  expect(normalizeFolderTemplates(["x"])).toEqual({});
  expect(
    normalizeVaultSession({ folderTemplates: stored }).folderTemplates,
  ).toEqual({
    A: "T/a.md",
  });
});

it("lets the page lock only with a path and a clear yes or no", () => {
  const vaultId = "a".repeat(64);
  const args = { vaultId, path: "a.md", locked: true };
  expect(validateInvocation("set_lock", args)).toEqual(args);
  expect(validateInvocation("list_locks", { vaultId })).toEqual({ vaultId });
  for (const wrong of [
    { vaultId, path: "a.md" },
    { vaultId, path: 1, locked: true },
    { vaultId, path: "a.md", locked: "yes" },
    { ...args, force: true },
  ])
    expect(() => validateInvocation("set_lock", wrong)).toThrow();
});
