import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  loadSession,
  loadSettings,
  saveSession,
  saveSettings,
  sessionPath,
  settingsPath,
} from "./settings";

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("settings", () => {
  it("persists note typography and safely loads old or invalid preferences", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-fonts-"));
    temps.push(dir);
    saveSettings(dir, { fontFamily: "lora", fontSize: 24, lineHeight: 1.8 });
    expect(loadSettings(dir)).toMatchObject({
      fontFamily: "lora",
      fontSize: 24,
      lineHeight: 1.8,
    });
    fs.writeFileSync(
      settingsPath(dir),
      JSON.stringify({ fontFamily: "invalid", fontSize: -1, lineHeight: 99 }),
    );
    expect(loadSettings(dir)).toMatchObject({
      fontFamily: "inter",
      fontSize: 14,
      lineHeight: 1.55,
    });
    fs.writeFileSync(settingsPath(dir), JSON.stringify({ fontSize: 19 }));
    expect(loadSettings(dir)).toMatchObject({
      fontFamily: "inter",
      fontSize: 19,
    });
  });

  it("persists the expanded theme allowlist", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-set-themes-"));
    temps.push(dir);

    saveSettings(dir, {
      lightTheme: "tidepool",
      darkTheme: "aurora",
    });

    expect(loadSettings(dir)).toMatchObject({
      lightTheme: "tidepool",
      darkTheme: "aurora",
    });

    saveSettings(dir, {
      lightTheme: "not-a-theme",
      darkTheme: "also-not-a-theme",
    });
    expect(loadSettings(dir)).toMatchObject({
      lightTheme: "linen",
      darkTheme: "graphite",
    });
  });

  it("round trips settings and session", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-set-"));
    temps.push(dir);
    saveSettings(dir, {
      theme: "dark",
      lightTheme: "dawn",
      darkTheme: "nord",
      fontSize: 16,
      lineHeight: 1.55,
      tabSize: 2,
      wrapping: true,
      attachmentFolder: "attachments",
      navigationLayout: "tree",
    });
    const loaded = loadSettings(dir);
    expect(loaded.theme).toBe("dark");
    expect(loaded.lightTheme).toBe("dawn");
    expect(loaded.navigationLayout).toBe("tree");
    saveSession(dir, "vault-1", {
      tabs: [{ path: "a.md", preview: false }],
      activePath: "a.md",
      leftCollapsed: true,
      rightCollapsed: false,
      favorites: ["a.md"],
      workspaceMode: "tasks",
      tasksView: "list",
      tasksProject: "copper",
      tasksDestination: "project",
      tasksProjectView: "issues",
    });
    expect(loadSession(dir, "vault-1").tabs).toEqual([
      { path: "a.md", preview: false },
    ]);
    expect(loadSession(dir, "vault-1").workspaceMode).toBe("tasks");
    expect(loadSession(dir, "vault-1").tasksView).toBe("list");
    expect(loadSession(dir, "vault-1").tasksProject).toBe("copper");
    expect(loadSession(dir, "vault-1").tasksDestination).toBe("project");
    expect(loadSession(dir, "vault-1").tasksProjectView).toBe("issues");
  });

  it("keeps the templates of folders and cards as a view", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-templates-"));
    temps.push(dir);
    saveSession(dir, "vault-1", {
      folderTemplates: { Meetings: "Templates/Meeting.md", Bad: 3 as never },
      savedSearches: [{ id: "a", name: "A", query: "", view: "cards" }],
    });
    expect(loadSession(dir, "vault-1")).toMatchObject({
      folderTemplates: { Meetings: "Templates/Meeting.md" },
      savedSearches: [{ view: "cards" }],
    });
    expect(loadSession(dir, "vault-1").folderTemplates).not.toHaveProperty(
      "Bad",
    );
  });

  it("persists a Notes split and drops invalid or duplicated split tabs", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-split-"));
    temps.push(dir);
    saveSession(dir, "vault-1", {
      tabs: [{ path: "a.md", preview: false }],
      activePath: "a.md",
      notesSplit: {
        panes: [
          {
            tabs: [
              { path: "a.md", preview: false },
              { path: "b.md", preview: false },
            ],
            activePath: "b.md",
          },
          { tabs: [{ path: "c.md", preview: false }], activePath: null },
        ],
        focusedIndex: 0,
        sizes: [0.5, 0.25, 0.25],
      },
    });
    expect(loadSession(dir, "vault-1").notesSplit).toEqual({
      panes: [
        { tabs: [{ path: "b.md", preview: false }], activePath: "b.md" },
        { tabs: [{ path: "c.md", preview: false }], activePath: "c.md" },
      ],
      focusedIndex: 0,
      sizes: [0.5, 0.25, 0.25],
    });
    for (const notesSplit of [
      null,
      { panes: [] },
      { panes: [{ tabs: [{ path: "a.md", preview: false }] }] },
      { tabs: [{ path: "b.md", preview: false }], side: "left" },
      "broken",
    ]) {
      saveSession(dir, "vault-1", {
        tabs: [{ path: "a.md", preview: false }],
        notesSplit: notesSplit as never,
      });
      expect(loadSession(dir, "vault-1").notesSplit).toBeNull();
    }
    // Sizes that do not match the panes are dropped, the panes kept.
    saveSession(dir, "vault-1", {
      tabs: [{ path: "a.md", preview: false }],
      notesSplit: {
        panes: [{ tabs: [{ path: "b.md", preview: false }], activePath: null }],
        focusedIndex: 7,
        sizes: [1, 0],
      },
    });
    expect(loadSession(dir, "vault-1").notesSplit).toEqual({
      panes: [{ tabs: [{ path: "b.md", preview: false }], activePath: "b.md" }],
      focusedIndex: 1,
      sizes: null,
    });
    // Sessions written before split editors existed load as a single pane.
    fs.writeFileSync(
      sessionPath(dir, "vault-1"),
      JSON.stringify({ tabs: ["a.md"], activePath: "a.md" }),
    );
    expect(loadSession(dir, "vault-1").notesSplit).toBeNull();
  });

  it("old settings default navigation layout", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-set2-"));
    temps.push(dir);
    fs.writeFileSync(
      settingsPath(dir),
      JSON.stringify({
        theme: "dark",
        fontSize: 19,
        lineHeight: 1.7,
        tabSize: 4,
        wrapping: false,
        attachmentFolder: "files",
      }),
    );
    const settings = loadSettings(dir);
    expect(settings.navigationLayout).toBe("note-list");
    expect(settings.lightTheme).toBe("linen");
    expect(settings.fontSize).toBe(19);
    expect(settings.issueIdPrefix).toBe("ISSUE");
  });

  it("falls back from invalid legacy attachment folders and rejects invalid saves", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-set-folder-"));
    temps.push(dir);
    fs.writeFileSync(
      settingsPath(dir),
      JSON.stringify({ attachmentFolder: "/images" }),
    );

    expect(loadSettings(dir).attachmentFolder).toBe("attachments");
    expect(() => saveSettings(dir, { attachmentFolder: "../outside" })).toThrow(
      /parent|Vault/i,
    );
    expect(fs.readFileSync(settingsPath(dir), "utf8")).toContain("/images");
    expect(() => saveSettings(dir, { attachmentFolder: "/images" })).toThrow(
      /relative/i,
    );
    expect(fs.readFileSync(settingsPath(dir), "utf8")).toContain("/images");

    saveSettings(dir, {
      attachmentFolder: "Notes and Images/Raw Uploads",
    });
    expect(loadSettings(dir).attachmentFolder).toBe(
      "Notes and Images/Raw Uploads",
    );
  });

  it("migrates legacy string tabs", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-set3-"));
    temps.push(dir);
    const file = sessionPath(dir, "vault-legacy");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      JSON.stringify({
        tabs: ["legacy.md", { path: "preview.md", preview: true }],
        activePath: "preview.md",
        leftCollapsed: false,
        rightCollapsed: true,
      }),
    );
    const session = loadSession(dir, "vault-legacy");
    expect(session.tabs[0]).toEqual({ path: "legacy.md", preview: false });
    expect(session.tabs[1]).toEqual({ path: "preview.md", preview: true });
    expect(session.workspaceMode).toBe("notes");
    expect(session.tasksView).toBe("board");
    expect(session.tasksProject).toBeNull();
    expect(session.tasksDestination).toBe("all");
    expect(session.tasksProjectView).toBe("board");
  });

  it("drops the old transparency preference when saving settings", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-old-glass-"));
    temps.push(dir);
    fs.writeFileSync(
      settingsPath(dir),
      JSON.stringify({ windowTransparency: 40 }),
    );
    const settings = loadSettings(dir);
    expect(settings).not.toHaveProperty("windowTransparency");
    saveSettings(dir, settings);
    expect(
      JSON.parse(fs.readFileSync(settingsPath(dir), "utf8")),
    ).not.toHaveProperty("windowTransparency");
  });

  it("normalizes task settings and persisted navigation state", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-task-set-"));
    temps.push(dir);
    saveSettings(dir, {
      issueIdPrefix: "work2",
    });
    expect(loadSettings(dir)).toMatchObject({
      issueIdPrefix: "WORK2",
    });
    saveSession(dir, "vault-task", {
      tasksDestination: "active",
      tasksProjectOrder: ["two", "one", "two"],
      tasksPinnedProjects: ["one", "one"],
      tasksListColumnWidths: { id: 2, title: 9999 },
    });
    expect(loadSession(dir, "vault-task")).toMatchObject({
      tasksDestination: "all",
      tasksProjectOrder: ["two", "one"],
      tasksPinnedProjects: ["one"],
      tasksListColumnWidths: { id: 72, title: 560 },
    });
  });

  it("persists the Journal mode and view and defaults older sessions", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-journal-set-"));
    temps.push(dir);
    const view = {
      target: { kind: "tag", tag: "work" },
      back: [{ kind: "view", view: "all" }],
      forward: [],
    };
    saveSession(dir, "vault-journal", {
      workspaceMode: "journal",
      journalView: view,
    });
    expect(loadSession(dir, "vault-journal")).toMatchObject({
      workspaceMode: "journal",
      journalView: view,
    });
    saveSession(dir, "vault-old", {
      workspaceMode: "tasks",
      journalView: ["not", "a", "view"] as never,
    });
    expect(loadSession(dir, "vault-old")).toMatchObject({
      workspaceMode: "tasks",
      journalView: null,
    });
  });

  it("persists saved searches and their pins, dropping broken entries", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-searches-"));
    temps.push(dir);
    saveSession(dir, "vault-searches", {
      savedSearches: [
        { id: "a", name: "Ideas", query: "idea" },
        { id: "b", name: "Drafts", query: "draft" },
        { id: "c", name: "Blank", query: " " },
      ],
      pinnedSearches: ["b", "c", "gone"],
    });
    expect(loadSession(dir, "vault-searches")).toMatchObject({
      savedSearches: [
        { id: "a", name: "Ideas", query: "idea" },
        { id: "b", name: "Drafts", query: "draft" },
      ],
      pinnedSearches: ["b"],
    });
    saveSession(dir, "vault-old-searches", { favorites: [] });
    expect(loadSession(dir, "vault-old-searches")).toMatchObject({
      savedSearches: [],
      pinnedSearches: [],
    });
  });
});

it("round trips the sections of Today and keeps ones it does not know", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-today-"));
  temps.push(dir);
  const todaySections = { order: ["due", "later"], hidden: ["recent"] };
  saveSession(dir, "first", { todaySections });
  expect(loadSession(dir, "first").todaySections).toEqual(todaySections);
  expect(loadSession(dir, "second").todaySections).toEqual({
    order: [],
    hidden: [],
  });
});

it("round trips Notes tab groups per Vault", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-tab-groups-"));
  temps.push(dir);
  const tabs = [
    {
      path: "Note.md",
      preview: false,
      group: { name: "Trip", color: "blue" as const, collapsed: true },
    },
  ];
  saveSession(dir, "first", { tabs });
  expect(loadSession(dir, "first").tabs).toEqual(tabs);
  expect(loadSession(dir, "second").tabs).toEqual([]);
});
