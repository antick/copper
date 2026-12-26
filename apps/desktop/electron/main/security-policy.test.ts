import { expect, it } from "vitest";
import { validateInvocation } from "../../src/lib/copper/command-contract";
import {
  contentSecurityPolicy,
  rendererLocation,
  trustedRendererUrl,
} from "./security-policy";

it("only trusts the configured renderer location", () => {
  const expected = rendererLocation("/app/out/main");
  expect(trustedRendererUrl(`${expected}#/vault/test`, expected)).toBe(true);
  for (const url of [
    "https://evil.test",
    "file:///tmp/evil.html",
    `${expected}?evil=1`,
  ])
    expect(trustedRendererUrl(url, expected)).toBe(false);
  expect(
    trustedRendererUrl(
      "http://localhost:1420.evil.test/",
      "http://localhost:1420/",
    ),
  ).toBe(false);
  expect(() => rendererLocation("/app", "https://evil.test")).toThrow();
});
it("rejects forged paths, malformed payloads and unknown commands", () => {
  expect(() =>
    validateInvocation("load_session", { vaultId: "../../elsewhere" }),
  ).toThrow();
  expect(() =>
    validateInvocation("open_vault", { path: {}, trusted: true }),
  ).toThrow();
  expect(() => validateInvocation("__proto__", {})).toThrow();
  expect(() =>
    validateInvocation("install_update", { unexpected: true }),
  ).toThrow();
  expect(
    validateInvocation("read_file", {
      vaultId: "a".repeat(64),
      path: "note.md",
    }),
  ).toEqual({ vaultId: "a".repeat(64), path: "note.md" });
});
it("keeps production connections and remote scripts disabled", () => {
  const policy = contentSecurityPolicy();
  expect(policy).toContain("connect-src 'none'");
  expect(policy).toContain("script-src 'self'");
  expect(policy).not.toContain("unsafe-eval");
});

it("accepts an optional Git commit message and rejects other data types", () => {
  const vaultId = "a".repeat(64);
  expect(
    validateInvocation("git_publish", { vaultId, commitMessage: "My changes" }),
  ).toEqual({ vaultId, commitMessage: "My changes" });
  expect(validateInvocation("git_publish", { vaultId })).toEqual({ vaultId });
  for (const commitMessage of [null, 42, {}, ["message"]]) {
    expect(() =>
      validateInvocation("git_publish", { vaultId, commitMessage }),
    ).toThrow();
  }
});

it("accepts a Notes split in saved sessions and rejects malformed ones", () => {
  const vaultId = "a".repeat(64);
  const session = {
    tabs: [{ path: "a.md", preview: false }],
    activePath: "a.md",
    leftCollapsed: false,
    rightCollapsed: false,
    favorites: [],
    workspaceMode: "notes",
    tasksView: "board",
    tasksProject: null,
    tasksDestination: "all",
    tasksProjectView: "board",
    tasksTabs: [],
    activeTasksTabId: null,
    tasksProjectOrder: [],
    tasksPinnedProjects: [],
    tasksListColumnWidths: {},
  };
  const withGroup = (group: unknown) =>
    validateInvocation("save_session", {
      vaultId,
      session: { ...session, tabs: [{ ...session.tabs[0], group }] },
    });
  expect(() =>
    withGroup({ name: "Trip", color: "blue", collapsed: true }),
  ).not.toThrow();
  expect(() =>
    withGroup({ name: "Trip", color: "blue", collapsed: "yes" }),
  ).toThrow();
  const notesSplit = {
    panes: [{ tabs: [{ path: "b.md", preview: false }], activePath: "b.md" }],
    focusedIndex: 1,
    sizes: [0.6, 0.4],
  };
  expect(() =>
    validateInvocation("save_session", { vaultId, session }),
  ).not.toThrow();
  expect(() =>
    validateInvocation("save_session", {
      vaultId,
      session: { ...session, notesSplit },
    }),
  ).not.toThrow();
  for (const bad of [
    { ...notesSplit, focusedIndex: "1" },
    { ...notesSplit, sizes: ["0.6"] },
    { ...notesSplit, panes: [{ tabs: ["b.md"], activePath: null }] },
    { ...notesSplit, panes: [{ tabs: [], activePath: null, side: "left" }] },
    { ...notesSplit, extra: true },
  ])
    expect(() =>
      validateInvocation("save_session", {
        vaultId,
        session: { ...session, notesSplit: bad },
      }),
    ).toThrow();
});
