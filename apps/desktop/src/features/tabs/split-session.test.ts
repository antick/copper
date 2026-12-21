import { describe, expect, it } from "vitest";
import {
  emptySession,
  type SessionAction,
  type SessionState,
  sessionReducer,
} from "@/features/tabs/session-reducer";

function run(state: SessionState, ...actions: SessionAction[]) {
  return actions.reduce(sessionReducer, state);
}

const pinned = (path: string) => ({ path, preview: false });

function twoNotes() {
  return run(
    emptySession,
    { type: "open-pinned", path: "a.md" },
    { type: "open-pinned", path: "b.md" },
  );
}

describe("split editor session", () => {
  it("moves the active note into a new focused pane on the right", () => {
    const state = run(twoNotes(), { type: "open-to-side" });
    expect(state.tabs).toEqual([pinned("b.md")]);
    expect(state.activePath).toBe("b.md");
    expect(state.split).toEqual({
      tabs: [pinned("a.md")],
      activePath: "a.md",
      side: "left",
    });
  });

  it("does not split a pane that has a single tab", () => {
    const state = run(emptySession, { type: "open-pinned", path: "a.md" });
    expect(run(state, { type: "open-to-side" })).toEqual(state);
  });

  it("swaps panes on focus without changing which side they are drawn on", () => {
    const split = run(twoNotes(), { type: "open-to-side" });
    const focused = run(split, { type: "focus-pane" });
    expect(focused.activePath).toBe("a.md");
    expect(focused.split).toEqual({
      tabs: [pinned("b.md")],
      activePath: "b.md",
      side: "right",
    });
    expect(run(focused, { type: "focus-pane" })).toEqual(split);
  });

  it("opens new notes in the focused pane and focuses the pane that already has a note", () => {
    let state = run(twoNotes(), { type: "open-to-side" });
    state = run(state, { type: "open-preview", path: "c.md" });
    expect(state.tabs.map((tab) => tab.path)).toEqual(["b.md", "c.md"]);

    state = run(state, { type: "open-pinned", path: "a.md" });
    expect(state.activePath).toBe("a.md");
    expect(state.tabs).toEqual([pinned("a.md")]);
    expect(state.split?.tabs.map((tab) => tab.path)).toEqual(["b.md", "c.md"]);
    // A note is never open in both panes.
    expect(state.split?.tabs.some((tab) => tab.path === "a.md")).toBe(false);
  });

  it("moves a note to the existing other pane and focuses it", () => {
    let state = run(
      twoNotes(),
      { type: "open-pinned", path: "c.md" },
      { type: "open-to-side" },
      { type: "focus-pane" },
    );
    expect(state.tabs.map((tab) => tab.path)).toEqual(["a.md", "b.md"]);
    state = run(state, { type: "open-to-side", path: "a.md" });
    expect(state.tabs.map((tab) => tab.path)).toEqual(["c.md", "a.md"]);
    expect(state.activePath).toBe("a.md");
    expect(state.split?.tabs.map((tab) => tab.path)).toEqual(["b.md"]);
  });

  it("closes the split when a pane loses its last tab", () => {
    const split = run(twoNotes(), { type: "open-to-side" });
    const closedFocused = run(split, { type: "close", path: "b.md" });
    expect(closedFocused.split).toBeUndefined();
    expect(closedFocused.tabs).toEqual([pinned("a.md")]);
    expect(closedFocused.activePath).toBe("a.md");

    const closedOther = run(split, { type: "close", path: "a.md" });
    expect(closedOther.split).toBeUndefined();
    expect(closedOther.tabs).toEqual([pinned("b.md")]);
  });

  it("merges tabs back into the focused pane on close split", () => {
    const state = run(
      twoNotes(),
      { type: "open-to-side" },
      { type: "close-split" },
    );
    expect(state.split).toBeUndefined();
    expect(state.tabs.map((tab) => tab.path)).toEqual(["b.md", "a.md"]);
    expect(state.activePath).toBe("b.md");
  });

  it("renames and removes paths in both panes", () => {
    let state = run(
      twoNotes(),
      { type: "open-pinned", path: "folder/c.md" },
      { type: "open-to-side" },
    );
    state = run(state, { type: "rename", from: "a.md", to: "z.md" });
    expect(state.split?.tabs.map((tab) => tab.path)).toEqual(["z.md", "b.md"]);
    state = run(state, { type: "rename", from: "folder", to: "moved" });
    expect(state.activePath).toBe("moved/c.md");
    state = run(state, { type: "remove", path: "b.md" });
    expect(state.split?.tabs.map((tab) => tab.path)).toEqual(["z.md"]);
    state = run(state, { type: "remove", path: "moved" });
    expect(state.split).toBeUndefined();
    expect(state.activePath).toBe("z.md");
  });

  it("restores a saved split and drops invalid or duplicated split tabs", () => {
    const restored = run(emptySession, {
      type: "restore",
      session: {
        tabs: [pinned("a.md")],
        activePath: "a.md",
        split: {
          tabs: [pinned("a.md"), pinned("b.md")],
          activePath: "x.md",
          side: "left",
        },
      },
    });
    expect(restored.split).toEqual({
      tabs: [pinned("b.md")],
      activePath: "b.md",
      side: "left",
    });

    const missing = run(emptySession, {
      type: "restore",
      session: { tabs: [pinned("a.md")], split: { tabs: [pinned("gone.md")] } },
      availablePaths: ["a.md"],
    });
    expect(missing.split).toBeUndefined();

    const older = run(emptySession, {
      type: "restore",
      session: { tabs: ["a.md"], activePath: "a.md" },
    });
    expect(older.split).toBeUndefined();
    expect(older.tabs).toEqual([pinned("a.md")]);
  });

  it("promotes the split when the focused pane was saved empty", () => {
    const state = run(emptySession, {
      type: "restore",
      session: { tabs: [], split: { tabs: [pinned("b.md")], side: "right" } },
    });
    expect(state.split).toBeUndefined();
    expect(state.tabs).toEqual([pinned("b.md")]);
    expect(state.activePath).toBe("b.md");
  });
});
