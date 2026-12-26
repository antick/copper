import { describe, expect, it } from "vitest";
import {
  editorPanes,
  emptySession,
  MAX_EDITOR_PANES,
  type SessionAction,
  type SessionState,
  sessionReducer,
} from "@/features/tabs/session-reducer";

function run(state: SessionState, ...actions: SessionAction[]) {
  return actions.reduce(sessionReducer, state);
}

const pinned = (path: string) => ({ path, preview: false });

function open(...paths: string[]) {
  return run(
    emptySession,
    ...paths.map((path) => ({ type: "open-pinned" as const, path })),
  );
}

/** Each pane's tab paths in screen order, with `*` marking the focused pane. */
function layout(state: SessionState) {
  return editorPanes(state).map(
    (pane) =>
      `${pane.focused ? "*" : ""}${pane.tabs.map((tab) => tab.path).join(",")}`,
  );
}

describe("split editor session", () => {
  it("moves the active note into a new focused pane on the right", () => {
    const state = run(open("a.md", "b.md"), { type: "open-to-side" });
    expect(state.tabs).toEqual([pinned("b.md")]);
    expect(state.activePath).toBe("b.md");
    expect(state.split).toMatchObject({
      panes: [{ tabs: [pinned("a.md")], activePath: "a.md" }],
      focusedIndex: 1,
    });
    expect(layout(state)).toEqual(["a.md", "*b.md"]);
  });

  it("does not split a pane that has a single tab", () => {
    const state = open("a.md");
    expect(run(state, { type: "open-to-side" })).toEqual(state);
  });

  it("opens a file that is not open yet, beside the current one", () => {
    let state = run(
      emptySession,
      { type: "open-preview", path: "paper.pdf" },
      { type: "open-to-side", path: "paper.md" },
    );
    expect(layout(state)).toEqual(["paper.pdf", "*paper.md"]);
    // Asked for again from the first pane, it only gets the focus.
    state = run(
      state,
      { type: "focus-pane", index: 0 },
      { type: "open-to-side", path: "paper.md" },
    );
    expect(layout(state)).toEqual(["paper.pdf", "*paper.md"]);
    expect(state.activePath).toBe("paper.md");
  });

  it("adds panes up to the limit, then moves notes to the neighbouring pane", () => {
    let state = open("a.md", "b.md", "c.md", "d.md", "e.md");
    state = run(
      state,
      { type: "open-to-side", path: "e.md" },
      { type: "focus-pane", index: 0 },
      { type: "open-to-side", path: "d.md" },
      { type: "focus-pane", index: 0 },
      { type: "open-to-side", path: "c.md" },
    );
    expect(MAX_EDITOR_PANES).toBe(4);
    expect(layout(state)).toEqual(["a.md,b.md", "*c.md", "d.md", "e.md"]);

    state = run(state, { type: "focus-pane", index: 0 });
    state = run(state, { type: "open-to-side", path: "b.md" });
    expect(layout(state)).toEqual(["a.md", "*c.md,b.md", "d.md", "e.md"]);
  });

  it("moves a pane's only note to the neighbouring pane", () => {
    const state = run(
      open("a.md", "b.md"),
      { type: "open-to-side" },
      { type: "open-to-side", path: "b.md" },
    );
    expect(state.split).toBeUndefined();
    expect(state.tabs.map((tab) => tab.path)).toEqual(["a.md", "b.md"]);
    expect(state.activePath).toBe("b.md");
  });

  it("focuses panes by position and cycles to the next pane", () => {
    const split = run(open("a.md", "b.md", "c.md"), { type: "open-to-side" });
    expect(layout(split)).toEqual(["a.md,b.md", "*c.md"]);
    const first = run(split, { type: "focus-pane", index: 0 });
    expect(first.activePath).toBe("b.md");
    expect(layout(first)).toEqual(["*a.md,b.md", "c.md"]);
    expect(run(first, { type: "focus-pane" })).toEqual(split);
    expect(run(split, { type: "focus-pane" })).toEqual(first);
    // Pane ids stay with their panes so editors keep their state.
    expect(editorPanes(first).map((pane) => pane.id)).toEqual(
      editorPanes(split).map((pane) => pane.id),
    );
  });

  it("opens new notes in the focused pane and focuses the pane that already has a note", () => {
    let state = run(open("a.md", "b.md"), { type: "open-to-side" });
    state = run(state, { type: "open-preview", path: "c.md" });
    expect(layout(state)).toEqual(["a.md", "*b.md,c.md"]);

    state = run(state, { type: "open-pinned", path: "a.md" });
    expect(state.activePath).toBe("a.md");
    expect(layout(state)).toEqual(["*a.md", "b.md,c.md"]);
  });

  it("drags a tab into another pane at a position and focuses that pane", () => {
    let state = run(open("a.md", "b.md", "c.md"), { type: "open-to-side" });
    state = run(state, { type: "move-tab", path: "a.md", pane: 1, index: 0 });
    expect(layout(state)).toEqual(["b.md", "*a.md,c.md"]);
    expect(state.activePath).toBe("a.md");

    // Dropping the last tab of a pane closes that pane.
    state = run(state, { type: "move-tab", path: "b.md", pane: 1 });
    expect(state.split).toBeUndefined();
    expect(state.tabs.map((tab) => tab.path)).toEqual(["a.md", "c.md", "b.md"]);
  });

  it("reorders when a tab is dropped in its own pane", () => {
    const state = run(open("a.md", "b.md", "c.md"), {
      type: "move-tab",
      path: "a.md",
      pane: 0,
      index: 3,
    });
    expect(state.tabs.map((tab) => tab.path)).toEqual(["b.md", "c.md", "a.md"]);
  });

  it("leaves a tab in place when it is dropped on its own pane's editor", () => {
    const state = run(open("a.md", "b.md", "c.md"), { type: "open-to-side" });
    expect(run(state, { type: "move-tab", path: "a.md", pane: 0 })).toEqual(
      state,
    );
  });

  it("drags a tab to an editor edge to make a new pane there", () => {
    let state = open("a.md", "b.md", "c.md");
    state = run(state, {
      type: "move-tab",
      path: "c.md",
      pane: 0,
      newPane: "before",
    });
    expect(layout(state)).toEqual(["*c.md", "a.md,b.md"]);
    state = run(state, {
      type: "move-tab",
      path: "a.md",
      pane: 1,
      newPane: "after",
    });
    expect(layout(state)).toEqual(["c.md", "b.md", "*a.md"]);
    // A pane's only tab dropped beside its own pane changes nothing.
    expect(
      run(state, { type: "move-tab", path: "a.md", pane: 2, newPane: "after" }),
    ).toEqual(state);
  });

  it("does not make a fifth pane", () => {
    let state = open("a.md", "b.md", "c.md", "d.md", "e.md");
    for (const path of ["e.md", "d.md", "c.md"]) {
      state = run(
        state,
        { type: "focus-pane", index: 0 },
        { type: "open-to-side", path },
      );
    }
    expect(editorPanes(state)).toHaveLength(4);
    expect(
      run(state, { type: "move-tab", path: "a.md", pane: 0, newPane: "after" }),
    ).toEqual(state);
  });

  it("closes the split when a pane loses its last tab", () => {
    const split = run(open("a.md", "b.md"), { type: "open-to-side" });
    const closedFocused = run(split, { type: "close", path: "b.md" });
    expect(closedFocused.split).toBeUndefined();
    expect(closedFocused.tabs).toEqual([pinned("a.md")]);
    expect(closedFocused.activePath).toBe("a.md");

    const closedOther = run(split, { type: "close", path: "a.md" });
    expect(closedOther.split).toBeUndefined();
    expect(closedOther.tabs).toEqual([pinned("b.md")]);
  });

  it("closes one pane and keeps its tabs in the pane beside it", () => {
    let state = open("a.md", "b.md", "c.md");
    state = run(
      state,
      { type: "open-to-side", path: "c.md" },
      { type: "focus-pane", index: 0 },
      { type: "open-to-side", path: "b.md" },
    );
    expect(layout(state)).toEqual(["a.md", "*b.md", "c.md"]);
    const closed = run(state, { type: "close-pane" });
    expect(layout(closed)).toEqual(["*a.md,b.md", "c.md"]);
    expect(closed.activePath).toBe("b.md");
    expect(layout(run(state, { type: "close-pane", index: 0 }))).toEqual([
      "*b.md,a.md",
      "c.md",
    ]);
  });

  it("keeps the remaining pane's id when the split closes, and never reuses a live id", () => {
    const ids = (state: SessionState) => editorPanes(state).map((p) => p.id);
    const split = run(open("a.md", "b.md"), { type: "open-to-side" });
    expect(ids(split)).toEqual([0, 1]);

    const closedLeft = run(split, { type: "close-pane", index: 0 });
    expect(closedLeft.split).toBeUndefined();
    expect(ids(closedLeft)).toEqual([1]);
    const closedLeftTab = run(split, { type: "close", path: "a.md" });
    expect(ids(closedLeftTab)).toEqual([1]);
    const merged = run(split, { type: "close-split" });
    expect(ids(merged)).toEqual([1]);

    const again = run(closedLeft, { type: "open-to-side" });
    expect(ids(again)).toEqual([1, 2]);
    expect(ids(run(split, { type: "close-pane", index: 1 }))).toEqual([0]);
  });

  it("merges every pane into the focused one on close split", () => {
    const state = run(
      open("a.md", "b.md"),
      { type: "open-to-side" },
      { type: "close-split" },
    );
    expect(state.split).toBeUndefined();
    expect(state.tabs.map((tab) => tab.path)).toEqual(["b.md", "a.md"]);
    expect(state.activePath).toBe("b.md");
  });

  it("keeps pane sizes, splits a pane's share for a new pane and gives a closed pane's share to its neighbour", () => {
    let state = run(open("a.md", "b.md", "c.md"), { type: "open-to-side" });
    state = run(state, { type: "resize-panes", sizes: [3, 1] });
    expect(state.split?.sizes).toEqual([0.75, 0.25]);
    // Invalid sizes are ignored.
    expect(run(state, { type: "resize-panes", sizes: [1] })).toEqual(state);
    expect(run(state, { type: "resize-panes", sizes: [1, -1] })).toEqual(state);

    state = run(state, { type: "focus-pane", index: 0 });
    state = run(state, { type: "open-to-side", path: "b.md" });
    expect(layout(state)).toEqual(["a.md", "*b.md", "c.md"]);
    expect(state.split?.sizes).toEqual([0.375, 0.375, 0.25]);

    state = run(state, { type: "close", path: "c.md" });
    expect(state.split?.sizes).toEqual([0.375, 0.625]);
  });

  it("renames and removes paths in every pane", () => {
    let state = run(open("a.md", "b.md", "folder/c.md"), {
      type: "open-to-side",
    });
    state = run(state, { type: "rename", from: "a.md", to: "z.md" });
    expect(layout(state)).toEqual(["z.md,b.md", "*folder/c.md"]);
    state = run(state, { type: "rename", from: "folder", to: "moved" });
    expect(state.activePath).toBe("moved/c.md");
    state = run(state, { type: "remove", path: "b.md" });
    expect(layout(state)).toEqual(["z.md", "*moved/c.md"]);
    state = run(state, { type: "remove", path: "moved" });
    expect(state.split).toBeUndefined();
    expect(state.activePath).toBe("z.md");
  });

  it("restores a saved split and drops invalid or duplicated tabs", () => {
    const restored = run(emptySession, {
      type: "restore",
      session: {
        tabs: [pinned("a.md")],
        activePath: "a.md",
        split: {
          panes: [
            { tabs: [pinned("a.md"), pinned("b.md")], activePath: "x.md" },
            { tabs: [pinned("b.md"), pinned("c.md")], activePath: "c.md" },
          ],
          focusedIndex: 1,
          sizes: [1, 2, 1],
        },
      },
    });
    expect(layout(restored)).toEqual(["b.md", "*a.md", "c.md"]);
    expect(editorPanes(restored)[0].activePath).toBe("b.md");
    expect(restored.split?.sizes).toEqual([0.25, 0.5, 0.25]);

    const missing = run(emptySession, {
      type: "restore",
      session: {
        tabs: [pinned("a.md")],
        split: { panes: [{ tabs: [pinned("gone.md")] }], focusedIndex: 0 },
      },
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

  it("promotes the other pane when the focused pane was saved empty", () => {
    const state = run(emptySession, {
      type: "restore",
      session: {
        tabs: [],
        split: { panes: [{ tabs: [pinned("b.md")] }], focusedIndex: 0 },
      },
    });
    expect(state.split).toBeUndefined();
    expect(state.tabs).toEqual([pinned("b.md")]);
    expect(state.activePath).toBe("b.md");
  });
});

describe("tab group ordering", () => {
  const group = { name: "Trip", color: "blue" as const, collapsed: false };
  const a = { ...pinned("a"), group };
  const b = { ...pinned("b"), group };
  const x = pinned("x");

  it("crosses a group in either direction and reorders members within it", () => {
    const start = { ...emptySession, tabs: [x, a, b], activePath: "b" };
    const right = run(start, { type: "reorder", from: 0, to: 1 });
    expect(right.tabs).toEqual([a, b, x]);
    expect(right.activePath).toBe("b");
    expect(run(right, { type: "reorder", from: 2, to: 1 })).toEqual(start);
    expect(run(right, { type: "reorder", from: 1, to: 2 })).toEqual(start);
    expect(run(right, { type: "reorder", from: 1, to: 0 }).tabs).toEqual([
      b,
      a,
      x,
    ]);
    expect(
      run(start, { type: "move-tab", path: "x", pane: 0, index: 2 }).tabs,
    ).toEqual([a, b, x]);
  });

  it("repairs a fragmented session and reunites members after split moves and merges", () => {
    const start = run(emptySession, {
      type: "restore",
      session: { tabs: [a, x, b], activePath: "b" },
    });
    expect(start.tabs).toEqual([a, b, x]);
    expect(start.activePath).toBe("b");
    const split = run(start, { type: "open-to-side" });
    expect(layout(split)).toEqual(["a,x", "*b"]);
    for (const action of [
      { type: "close-pane" },
      { type: "move-tab", path: "b", pane: 0 },
    ] as const) {
      const merged = run(split, action);
      expect(merged.tabs).toEqual(start.tabs);
      expect(merged.activePath).toBe("b");
    }
    const merged = run(
      split,
      { type: "focus-pane", index: 0 },
      { type: "close-split" },
    );
    expect(merged.tabs).toEqual(start.tabs);
    expect(merged.activePath).toBe("x");
  });
});
