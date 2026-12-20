import { describe, expect, it } from "vitest";
import {
  filterJournalEntries,
  groupJournalEntries,
  journalActivity,
  journalTagTree,
} from "@/features/journal/journal-model";
import {
  journalNotePath,
  resolveNoteLink,
} from "@/features/journal/journal-notes";
import {
  initialJournalTabsState,
  journalTabsReducer,
} from "@/features/journal/journal-tabs";
import type { JournalEntry } from "@/lib/copper/journal";
import {
  type JournalSessionTabInput,
  normalizeVaultSession,
} from "@/lib/copper/settings";
import {
  extractJournalTags,
  isJournalSourcePath,
  isJournalStorageDirectory,
  journalChecklistCounts,
  journalEntryPath,
  journalEntryTitle,
  toggleJournalChecklistLine,
} from "../../../shared/journal";

const NOW = new Date(2026, 11, 20, 15, 0, 0);

function at(daysAgo: number, hour = 10) {
  const date = new Date(NOW);
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

function entry(partial: Partial<JournalEntry> & { id: string }): JournalEntry {
  return {
    path: `.copper/journal/entries/2026/12/${partial.id}.md`,
    body: "",
    created: at(0),
    updated: at(0),
    pinned: false,
    archived: false,
    tags: [],
    openTasks: 0,
    doneTasks: 0,
    hash: "h",
    ...partial,
  };
}

describe("shared Journal parsing", () => {
  it("finds inline and nested tags but not headings, numbers or code", () => {
    expect(
      extractJournalTags(
        "# Heading\nShip #Copper and #copper/UX, issue #42, (#idea)\n`#code`\n```\n#fenced\n```\nend#notatag",
      ),
    ).toEqual(["copper", "copper/ux", "idea"]);
  });

  it("counts and toggles only the requested checklist line", () => {
    const body = "Plan\n- [ ] one\n  * [x] two\n```\n- [ ] code\n```";
    expect(journalChecklistCounts(body)).toEqual({ open: 1, done: 1 });
    expect(toggleJournalChecklistLine(body, 1)).toBe(
      "Plan\n- [x] one\n  * [x] two\n```\n- [ ] code\n```",
    );
    expect(toggleJournalChecklistLine(body, 2)).toContain("  * [ ] two");
    expect(toggleJournalChecklistLine(body, 0)).toBe(body);
  });

  it("derives titles and validates Journal storage paths", () => {
    expect(
      journalEntryTitle(
        "\n- [ ] **Call** [[Mia|mum]] about [plans](https://x.y)",
      ),
    ).toBe("Call mum about plans");
    expect(journalEntryTitle("   ")).toBe("Journal entry");
    const path = journalEntryPath("20261220-094201-a1b2", false);
    expect(path).toBe(
      ".copper/journal/entries/2026/12/20261220-094201-a1b2.md",
    );
    expect(isJournalSourcePath(path)).toBe(true);
    expect(
      isJournalSourcePath(".copper/journal/entries/2026/12/notes.md"),
    ).toBe(false);
    expect(isJournalStorageDirectory(".copper/journal/archive/2026")).toBe(
      true,
    );
    expect(isJournalStorageDirectory(".copper/other")).toBe(false);
    expect(() => journalEntryPath("../x", false)).toThrow();
  });
});

describe("Journal model", () => {
  const entries = [
    entry({
      id: "20261220-100000-aaaa",
      tags: ["copper/ux"],
      body: "Quick capture",
    }),
    entry({
      id: "20261220-090000-bbbb",
      pinned: true,
      openTasks: 2,
      body: "Weekly focus",
    }),
    entry({
      id: "20261219-100000-cccc",
      created: at(1),
      tags: ["home"],
      body: "Groceries",
    }),
    entry({
      id: "20261210-100000-dddd",
      created: at(10),
      archived: true,
      tags: ["old"],
      body: "Old",
    }),
  ];

  it("filters by view, nested tag and text", () => {
    const ids = (list: JournalEntry[]) => list.map((item) => item.id.slice(-4));
    expect(
      ids(
        filterJournalEntries(entries, { kind: "view", view: "all" }, "", NOW),
      ),
    ).toEqual(["aaaa", "bbbb", "cccc"]);
    expect(
      ids(
        filterJournalEntries(entries, { kind: "view", view: "today" }, "", NOW),
      ),
    ).toEqual(["aaaa", "bbbb"]);
    expect(
      ids(
        filterJournalEntries(entries, { kind: "view", view: "open" }, "", NOW),
      ),
    ).toEqual(["bbbb"]);
    expect(
      ids(
        filterJournalEntries(
          entries,
          { kind: "view", view: "archived" },
          "",
          NOW,
        ),
      ),
    ).toEqual(["dddd"]);
    expect(
      ids(
        filterJournalEntries(entries, { kind: "tag", tag: "copper" }, "", NOW),
      ),
    ).toEqual(["aaaa"]);
    expect(
      ids(
        filterJournalEntries(
          entries,
          { kind: "view", view: "all" },
          "GROC",
          NOW,
        ),
      ),
    ).toEqual(["cccc"]);
  });

  it("groups pinned entries first, then by local day", () => {
    const groups = groupJournalEntries(
      filterJournalEntries(entries, { kind: "view", view: "all" }, "", NOW),
      { kind: "view", view: "all" },
      NOW,
    );
    expect(groups.map((group) => [group.label, group.entries.length])).toEqual([
      ["Pinned", 1],
      ["Today", 1],
      ["Yesterday", 1],
    ]);
    expect(
      groupJournalEntries(
        entries.slice(1, 2),
        { kind: "view", view: "pinned" },
        NOW,
      )[0].label,
    ).toBe("Today");
  });

  it("builds a tag tree with parent counts from active entries", () => {
    expect(journalTagTree(entries)).toEqual([
      { tag: "copper", name: "copper", depth: 0, count: 1 },
      { tag: "copper/ux", name: "ux", depth: 1, count: 1 },
      { tag: "home", name: "home", depth: 0, count: 1 },
    ]);
  });

  it("computes streak and heatmap levels by local day", () => {
    const activity = journalActivity(entries, NOW);
    expect(activity.total).toBe(3);
    expect(activity.streak).toBe(2);
    expect(activity.weeks).toHaveLength(17);
    const cells = activity.weeks.flat().filter(Boolean);
    const today = cells.at(-1);
    expect(today).toMatchObject({ count: 2, level: 2 });
    expect(
      activity.weeks
        .at(-1)
        ?.slice(NOW.getDay() + 1)
        .every((cell) => cell === null),
    ).toBe(true);
    expect(journalActivity(entries.slice(2, 3), NOW).streak).toBe(1);
    expect(journalActivity([], NOW).streak).toBe(0);
  });
});

describe("Journal tabs and session", () => {
  it("navigates with history and keeps one tab open", () => {
    let state = journalTabsReducer(initialJournalTabsState, {
      type: "navigate",
      target: { kind: "tag", tag: "copper" },
    });
    expect(state.tabs[0].target).toEqual({ kind: "tag", tag: "copper" });
    state = journalTabsReducer(state, { type: "back" });
    expect(state.tabs[0].target).toEqual({ kind: "view", view: "all" });
    state = journalTabsReducer(state, { type: "forward" });
    expect(state.tabs[0].target).toEqual({ kind: "tag", tag: "copper" });
    expect(
      journalTabsReducer(state, { type: "close", id: state.activeTabId }),
    ).toBe(state);
    state = journalTabsReducer(state, {
      type: "open-pinned",
      id: "second",
      target: { kind: "view", view: "pinned" },
    });
    state = journalTabsReducer(state, { type: "close", id: "second" });
    expect(state.tabs).toHaveLength(1);
    state = journalTabsReducer(state, { type: "reopen" });
    expect(state.activeTabId).toBe("second");
  });

  it("normalizes persisted Journal tabs and defaults older sessions", () => {
    const restored = normalizeVaultSession({
      workspaceMode: "journal",
      journalTabs: [
        { id: "a", target: { kind: "tag", tag: "Copper/UX" } },
        { id: "a", target: { kind: "view", view: "pinned" } },
        { id: "b", target: { kind: "view", view: "bogus" } },
        {
          id: "c",
          target: { kind: "view", view: "open" },
          back: [{ kind: "nope" }],
        },
      ] as unknown as JournalSessionTabInput[],
      activeJournalTabId: "missing",
    });
    expect(restored.workspaceMode).toBe("journal");
    expect(restored.journalTabs.map((tab) => [tab.id, tab.target])).toEqual([
      ["a", { kind: "tag", tag: "copper/ux" }],
      ["c", { kind: "view", view: "open" }],
    ]);
    expect(restored.journalTabs[1].back).toEqual([]);
    expect(restored.activeJournalTabId).toBe("a");

    const old = normalizeVaultSession({ workspaceMode: "tasks" });
    expect(old.journalTabs).toEqual([
      {
        id: "journal-home",
        target: { kind: "view", view: "all" },
        back: [],
        forward: [],
        preview: false,
      },
    ]);
    expect(old.activeJournalTabId).toBe("journal-home");
  });
});

describe("Journal note helpers", () => {
  const notes = [
    { path: "Inbox/Reading notes.md", title: "Reading notes" },
    { path: "Projects/copper.md", title: "Copper app" },
  ];

  it("resolves wikilinks by path, file name and title", () => {
    expect(resolveNoteLink(notes, "reading NOTES")).toBe(
      "Inbox/Reading notes.md",
    );
    expect(resolveNoteLink(notes, "Projects/copper#Plan")).toBe(
      "Projects/copper.md",
    );
    expect(resolveNoteLink(notes, "Copper App")).toBe("Projects/copper.md");
    expect(resolveNoteLink(notes, "Missing")).toBeUndefined();
  });

  it("creates safe, unique note names", () => {
    expect(journalNotePath('Plan: "v2"/next?', new Set())).toBe(
      "Plan v2 next.md",
    );
    expect(journalNotePath("..hidden", new Set())).toBe("hidden.md");
    expect(journalNotePath("Idea", new Set(["idea.md", "Idea 2.md"]))).toBe(
      "Idea 3.md",
    );
    expect(journalNotePath("///", new Set())).toBe("Journal note.md");
  });
});
