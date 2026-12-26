import { describe, expect, it } from "vitest";
import {
  filterJournalEntries,
  groupJournalEntries,
  journalActivity,
  journalTagTree,
} from "@/features/journal/journal-model";
import {
  initialJournalNavigation,
  journalNavigationReducer,
} from "@/features/journal/journal-navigation";
import {
  journalLinkableNotes,
  journalNotePath,
  resolveNoteLink,
} from "@/features/journal/journal-notes";
import { validateInvocation } from "@/lib/copper/command-contract";
import type { JournalEntry } from "@/lib/copper/journal";
import { normalizeVaultSession } from "@/lib/copper/settings";
import { dispatchPreviewJournal } from "@/preview/preview-journal-service";
import {
  extractJournalTags,
  isJournalSourcePath,
  isJournalStorageDirectory,
  journalChecklistCounts,
  journalEntryPath,
  journalEntryTitle,
  journalIdDate,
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
  it("ignores link destinations and definitions while keeping visible tags", () => {
    expect(
      extractJournalTags(
        '[Contents](#section "go #hidden") (#visible) [see #label](https://example.org)\n\n[ref]: #other "more #metadata"',
      ),
    ).toEqual(["visible", "label"]);
  });

  it("finds inline and nested tags but not headings, numbers or code", () => {
    expect(
      extractJournalTags(
        "# Heading\nShip #Copper and #copper/UX, issue #42, (#idea)\n`#code`\n```\n#fenced\n```\nend#notatag",
      ),
    ).toEqual(["copper", "copper/ux", "idea"]);
  });

  it("requires the captured revision at the command and preview boundaries", () => {
    const path = journalEntryPath("20261220-090000-aaaa", false);
    const input = { vaultId: "a".repeat(64), path, body: "replacement" };
    const files = new Map([[path, "original"]]);
    for (const expectedHash of [undefined, "", "invalid"]) {
      const args = { ...input, expectedHash };
      expect(() => validateInvocation("update_journal_entry", args)).toThrow();
      expect(() =>
        dispatchPreviewJournal("update_journal_entry", args, files),
      ).toThrow();
      expect(files.get(path)).toBe("original");
    }
    expect(() =>
      validateInvocation("update_journal_entry", {
        ...input,
        expectedHash: "b".repeat(64),
      }),
    ).not.toThrow();
  });

  it("bounds nested tags and restores every accepted destination", () => {
    const longest = "a".repeat(200);
    const deepest = Array(16).fill("a").join("/");
    const excessive = Array(2000).fill("a").join("/");
    const tags = extractJournalTags(
      `#${longest} #${longest}x #${deepest} #${deepest}/b #${excessive}`,
    );
    expect(tags).toEqual([longest, deepest]);
    expect(
      journalTagTree([entry({ id: "a", tags: [...tags, excessive] })]),
    ).toHaveLength(17);
    for (const tag of tags) {
      const target = { kind: "tag", tag };
      expect(
        normalizeVaultSession({ journalView: { target, back: [target] } })
          .journalView,
      ).toMatchObject({ target, back: [target] });
    }
  });

  it("ignores headings and code inside Markdown containers", () => {
    const body = [
      "Topic #heading",
      "===",
      "",
      "> # Title #quoted",
      "",
      "Intro",
      "",
      "    #example",
      "    - [ ] sample",
      "",
      "> ```",
      "> - [ ] example",
      "> ```",
      "",
      "- [ ] real #work",
    ].join("\n");
    expect(extractJournalTags(body)).toEqual(["work"]);
    expect(journalChecklistCounts(body)).toEqual({ open: 1, done: 0 });
    expect(toggleJournalChecklistLine(body, 8)).toBe(body);
    expect(toggleJournalChecklistLine(body, 11)).toBe(body);
    expect(toggleJournalChecklistLine(body, 14)).toContain("- [x] real");
  });

  it("reads the local capture time from an entry id", () => {
    expect(journalIdDate("20261005-073000-abcd")).toEqual(
      new Date(2026, 9, 5, 7, 30, 0),
    );
    expect(journalIdDate("20261340-073000-abcd")).toBeUndefined();
    expect(journalIdDate("notes")).toBeUndefined();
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
    const { groups, hidden } = groupJournalEntries(
      filterJournalEntries(entries, { kind: "view", view: "all" }, "", NOW),
      { kind: "view", view: "all" },
      NOW,
    );
    expect(hidden).toBe(0);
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
      ).groups[0].label,
    ).toBe("Today");
  });

  it("pages day groups but always shows every pinned entry", () => {
    const many = Array.from({ length: 5 }, (_, n) =>
      entry({ id: `2026122${n}-000000-aaaa`, created: at(n), pinned: n === 4 }),
    );
    const { groups, hidden } = groupJournalEntries(
      many,
      { kind: "view", view: "all" },
      NOW,
      2,
    );
    expect(groups[0]).toMatchObject({ label: "Pinned" });
    expect(groups[0].entries.map((item) => item.id)).toEqual([
      "20261224-000000-aaaa",
    ]);
    expect(groups.slice(1).flatMap((group) => group.entries)).toHaveLength(2);
    expect(hidden).toBe(2);
  });

  it("builds a tag tree with parent counts from active entries", () => {
    expect(journalTagTree(entries)).toEqual([
      { tag: "copper", name: "copper", depth: 0, count: 1 },
      { tag: "copper/ux", name: "ux", depth: 1, count: 1 },
      { tag: "home", name: "home", depth: 0, count: 1 },
    ]);
  });

  it("nests tags under their own parent and counts only active entries", () => {
    const tagged = [
      entry({ id: "20261220-100000-aaaa", tags: ["work/meeting"] }),
      entry({ id: "20261220-100000-bbbb", tags: ["work-log"] }),
      entry({ id: "20261220-100000-cccc", tags: ["work"] }),
    ];
    expect(journalTagTree(tagged).map((node) => node.tag)).toEqual([
      "work",
      "work/meeting",
      "work-log",
    ]);
    const withArchived = [
      entry({ id: "20261220-100000-aaaa" }),
      entry({ id: "20261220-110000-bbbb", archived: true }),
    ];
    const activity = journalActivity(withArchived, NOW);
    expect(activity.total).toBe(1);
    expect(activity.weeks.flat().filter(Boolean).at(-1)).toMatchObject({
      count: 1,
    });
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

describe("Journal navigation and session", () => {
  it("shows one view with back and forward history", () => {
    const all = { kind: "view", view: "all" } as const;
    const tag = { kind: "tag", tag: "copper" } as const;
    const today = { kind: "view", view: "today" } as const;
    let state = journalNavigationReducer(initialJournalNavigation, {
      type: "navigate",
      target: tag,
    });
    expect(state).toEqual({ target: tag, back: [all], forward: [] });
    expect(
      journalNavigationReducer(state, { type: "navigate", target: tag }),
    ).toBe(state);
    state = journalNavigationReducer(state, { type: "back" });
    expect(state).toEqual({ target: all, back: [], forward: [tag] });
    expect(journalNavigationReducer(state, { type: "back" })).toBe(state);
    state = journalNavigationReducer(state, { type: "forward" });
    expect(state.target).toEqual(tag);
    state = journalNavigationReducer(state, { type: "back" });
    state = journalNavigationReducer(state, {
      type: "navigate",
      target: today,
    });
    expect(state).toEqual({ target: today, back: [all], forward: [] });
  });

  it("normalizes the persisted Journal view and defaults older sessions", () => {
    const restored = normalizeVaultSession({
      workspaceMode: "journal",
      journalView: {
        target: { kind: "tag", tag: "Copper/UX" },
        back: [{ kind: "view", view: "pinned" }, { kind: "nope" }],
        forward: "bad",
      },
    });
    expect(restored.workspaceMode).toBe("journal");
    expect(restored.journalView).toEqual({
      target: { kind: "tag", tag: "copper/ux" },
      back: [{ kind: "view", view: "pinned" }],
      forward: [],
    });
    expect(
      normalizeVaultSession({
        journalView: { target: { kind: "view", view: "bogus" } },
      }).journalView.target,
    ).toEqual({ kind: "view", view: "all" });
    expect(
      normalizeVaultSession({ workspaceMode: "tasks" }).journalView,
    ).toEqual({ target: { kind: "view", view: "all" }, back: [], forward: [] });
  });
});

describe("Journal note helpers", () => {
  const notes = [
    { path: "Inbox/Reading notes.md", title: "Reading notes" },
    { path: "Projects/copper.md", title: "Copper app" },
  ];

  it.each(["Plan", "Work/Plan"])(
    "prefers the exact %s path even outside the indexed page",
    (target) => {
      const exact = `${target}.md`;
      const nested = `A/${exact}`;
      const list = journalLinkableNotes(
        [nested, exact],
        [{ path: nested, title: "Plan" }],
      );
      expect(resolveNoteLink(list, `${target}#Budget`)).toBe(exact);
    },
  );

  it("resolves nested Markdown paths with exact paths before suffixes and .md before .markdown", () => {
    const paths = [
      "Work/Plan.markdown",
      "Other/Work/Plan.md",
      "Root/Tasks/Log.markdown",
      "Home/Plan.md",
    ];
    const list = journalLinkableNotes(paths, []);
    expect(resolveNoteLink(list, "work/plan#Intro")).toBe("Work/Plan.markdown");
    expect(resolveNoteLink(list, "Tasks/Log")).toBe("Root/Tasks/Log.markdown");
    const both = journalLinkableNotes([...paths, "Work/Plan.md"], []);
    expect(resolveNoteLink(both, "Work/Plan")).toBe("Work/Plan.md");
    expect(resolveNoteLink(both, "Work/Plan.markdown")).toBe(
      "Work/Plan.markdown",
    );
    expect(resolveNoteLink(list, "Tasks/Log.md")).toBeUndefined();
  });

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

  it("resolves links to notes beyond the capped index list", () => {
    const tree = Array.from({ length: 600 }, (_, n) => `Notes/note-${n}.md`);
    // The index list only carries the 500 most recently changed notes.
    const indexed = tree
      .slice(100)
      .map((path, n) => ({ path, title: `Title ${n + 100}` }));
    const notes = journalLinkableNotes([...tree, "assets/pic.png"], indexed);
    expect(notes).toHaveLength(600);
    expect(resolveNoteLink(indexed, "note-3")).toBeUndefined();
    expect(resolveNoteLink(notes, "note-3")).toBe("Notes/note-3.md");
    expect(resolveNoteLink(notes, "Title 250")).toBe("Notes/note-250.md");
  });

  it("truncates titles and promoted filenames at Unicode boundaries", () => {
    const prefix = "a".repeat(76);
    const title = journalEntryTitle(`${prefix}🙂abcd`);
    expect(title).toBe(`${prefix}🙂...`);
    const name = journalNotePath(`${"a".repeat(79)}🙂more`, new Set());
    expect(name).toBe(`${"a".repeat(79)}🙂.md`);
  });

  it("budgets multibyte names for atomic writes and numbered collisions", () => {
    const names = new Set<string>();
    for (let i = 1; i <= 12; i++) {
      const name = journalNotePath("計".repeat(70), names);
      expect(name.endsWith(i === 1 ? ".md" : ` ${i}.md`)).toBe(true);
      expect(name).toMatch(/^計+(?: \d+)?\.md$/);
      expect(
        new TextEncoder().encode(`.${name}.${"0".repeat(36)}.copper-tmp`)
          .length,
      ).toBeLessThanOrEqual(255);
      names.add(name);
    }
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

it("opens each case variant by its written path or suffix", () => {
  const notes = journalLinkableNotes(["Work/Plan.md", "Work/plan.md"], []);
  expect(resolveNoteLink(notes, "Work/Plan.md#Budget")).toBe("Work/Plan.md");
  expect(resolveNoteLink(notes, "Work/plan.md#Budget")).toBe("Work/plan.md");
  expect(resolveNoteLink(notes, "Plan#Budget")).toBe("Work/Plan.md");
  expect(resolveNoteLink(notes, "plan#Budget")).toBe("Work/plan.md");
  expect(resolveNoteLink(notes.slice(0, 1), "work/plan")).toBe("Work/Plan.md");
});
