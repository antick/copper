import { describe, expect, it } from "vitest";
import {
  normalizeSettings,
  normalizeVaultSession,
} from "@/lib/copper/settings";

describe("normalizeVaultSession", () => {
  it("keeps a valid Notes split and drops one without its own tabs", () => {
    const tabs = [{ path: "a.md", preview: false }];
    expect(
      normalizeVaultSession(
        {
          tabs,
          notesSplit: {
            panes: [
              {
                tabs: [{ path: "b.md" }, { path: "gone.md" }],
                activePath: "gone.md",
              },
              { tabs: [{ path: "c.md" }], activePath: "c.md" },
            ],
            focusedIndex: 1,
            sizes: [1, 2, 1],
          },
        },
        ["a.md", "b.md", "c.md"],
      ).notesSplit,
    ).toEqual({
      panes: [
        { tabs: [{ path: "b.md", preview: false }], activePath: "b.md" },
        { tabs: [{ path: "c.md", preview: false }], activePath: "c.md" },
      ],
      focusedIndex: 1,
      sizes: [1, 2, 1],
    });
    // A dropped pane moves the focused position and discards stale sizes.
    expect(
      normalizeVaultSession({
        tabs,
        notesSplit: {
          panes: [{ tabs }, { tabs: [{ path: "b.md" }] }],
          focusedIndex: 2,
          sizes: [1, 1, 1],
        },
      }).notesSplit,
    ).toEqual({
      panes: [{ tabs: [{ path: "b.md", preview: false }], activePath: "b.md" }],
      focusedIndex: 1,
      sizes: null,
    });
    expect(
      normalizeVaultSession({ tabs, notesSplit: { panes: [{ tabs }] } })
        .notesSplit,
    ).toBeNull();
    // Earlier split sessions without panes load as a single pane.
    expect(
      normalizeVaultSession({ tabs, notesSplit: { tabs: [{ path: "b.md" }] } })
        .notesSplit,
    ).toBeNull();
    expect(normalizeVaultSession({ tabs }).notesSplit).toBeNull();
  });

  it("keeps at most three unfocused Notes panes", () => {
    const panes = ["b", "c", "d", "e"].map((name) => ({
      tabs: [{ path: `${name}.md` }],
    }));
    const split = normalizeVaultSession({
      tabs: [{ path: "a.md", preview: false }],
      notesSplit: { panes, focusedIndex: 0, sizes: [1, 1, 1, 1, 1] },
    }).notesSplit;
    expect(split?.panes.map((pane) => pane.activePath)).toEqual([
      "b.md",
      "c.md",
      "d.md",
    ]);
    expect(split?.sizes).toBeNull();
  });

  it("defaults workspace fields from older sessions", () => {
    expect(normalizeVaultSession({ tabs: [], favorites: [] })).toMatchObject({
      workspaceMode: "notes",
      tasksView: "board",
      tasksProject: null,
      tasksDestination: "all",
      tasksProjectView: "board",
      activeTasksTabId: "tasks-home",
      tasksTabs: [
        expect.objectContaining({
          id: "tasks-home",
          target: { kind: "destination", destination: "all", view: "board" },
        }),
      ],
    });
  });

  it("round-trips valid task tabs and drops malformed targets", () => {
    const session = normalizeVaultSession({
      tasksTabs: [
        {
          id: "project",
          target: { kind: "project", project: "copper", view: "issues" },
          back: [{ kind: "destination", destination: "all", view: "board" }],
          forward: [],
          preview: false,
        },
        { id: "broken", target: { kind: "issue", issue: "" } },
      ],
      activeTasksTabId: "project",
    });
    expect(session.activeTasksTabId).toBe("project");
    expect(session.tasksTabs).toHaveLength(1);
    expect(session.tasksTabs[0].back).toHaveLength(1);
  });

  it("keeps a saved Tasks board scope", () => {
    expect(
      normalizeVaultSession({
        workspaceMode: "tasks",
        tasksView: "list",
        tasksProject: "copper",
      }),
    ).toMatchObject({
      workspaceMode: "tasks",
      tasksView: "list",
      tasksProject: "copper",
      tasksDestination: "project",
      tasksProjectView: "issues",
    });
  });

  it("keeps saved Tasks destinations and project surfaces", () => {
    expect(
      normalizeVaultSession({
        tasksDestination: "projects",
        tasksProjectView: "overview",
      }),
    ).toMatchObject({
      tasksDestination: "projects",
      tasksProjectView: "overview",
    });
  });

  it("normalizes task navigation order and bounded issue columns", () => {
    expect(
      normalizeVaultSession({
        tasksDestination: "completed",
        tasksProjectOrder: ["two", "one", "two", ""],
        tasksPinnedProjects: ["one", "one"],
        tasksListColumnWidths: { id: 2, title: 9999 },
      }),
    ).toMatchObject({
      tasksDestination: "all",
      tasksProjectOrder: ["two", "one"],
      tasksPinnedProjects: ["one"],
      tasksListColumnWidths: { id: 72, title: 560 },
    });
  });
});

describe("normalizeSettings", () => {
  it("keeps valid typography and repairs invalid or legacy preferences", () => {
    expect(normalizeSettings({})).toMatchObject({ fontFamily: "inter" });
    expect(
      normalizeSettings({
        fontFamily: "jetbrains-mono",
        fontSize: 24,
        lineHeight: 1.8,
      }),
    ).toMatchObject({
      fontFamily: "jetbrains-mono",
      fontSize: 24,
      lineHeight: 1.8,
    });
    expect(
      normalizeSettings(
        JSON.parse('{"fontFamily":"unknown","fontSize":0,"lineHeight":99}'),
      ),
    ).toMatchObject({
      fontFamily: "inter",
      fontSize: 14,
      lineHeight: 1.55,
    });
  });

  it("validates issue prefixes", () => {
    expect(normalizeSettings({ issueIdPrefix: "work2" })).toMatchObject({
      issueIdPrefix: "WORK2",
    });
    expect(normalizeSettings({ issueIdPrefix: "1bad" })).toMatchObject({
      issueIdPrefix: "ISSUE",
    });
  });
});
