import { describe, expect, it } from "vitest";
import {
  editorPanes,
  emptySession,
  type SessionAction,
  type SessionState,
  sessionReducer,
} from "@/features/tabs/session-reducer";
import { tabFolders } from "@/features/tabs/tab-folders";

const run = (state: SessionState, ...actions: SessionAction[]) =>
  actions.reduce(sessionReducer, state);
const open = (...paths: string[]) =>
  run(
    emptySession,
    ...paths.map((path): SessionAction => ({ type: "open-pinned", path })),
  );
const names = (state: SessionState) => state.tabs.map(({ path }) => path);

describe("closed tabs", () => {
  it("come back at their place, the last one first", () => {
    let state = run(
      open("a.md", "b.md", "c.md"),
      { type: "close", path: "b.md" },
      { type: "close", path: "a.md" },
    );
    expect(state.closed?.map(({ path }) => path)).toEqual(["b.md", "a.md"]);
    state = run(state, { type: "reopen", path: "a.md" });
    expect(names(state)).toEqual(["a.md", "c.md"]);
    expect(state.activePath).toBe("a.md");
    state = run(state, { type: "reopen", path: "b.md" });
    expect(names(state)).toEqual(["a.md", "b.md", "c.md"]);
    expect(state.closed).toEqual([]);
  });

  it("skip a deleted note and follow a renamed one", () => {
    const state = run(
      open("a.md", "b.md", "c.md"),
      { type: "close", path: "a.md" },
      { type: "close", path: "b.md" },
      { type: "remove", path: "b.md" },
      { type: "rename", from: "a.md", to: "x.md" },
    );
    expect(state.closed?.map(({ path }) => path)).toEqual(["x.md"]);
    // A deleted tab was not closed by the user.
    expect(run(state, { type: "remove", path: "c.md" }).closed).toHaveLength(1);
  });

  it("closes the others or those to the right in one pane", () => {
    const state = open("a.md", "b.md", "c.md", "d.md");
    const right = run(state, {
      type: "close-many",
      path: "b.md",
      which: "right",
    });
    expect(names(right)).toEqual(["a.md", "b.md"]);
    expect(right.activePath).toBe("b.md");
    // Opened again one by one, they are in order.
    expect(
      names(
        run(
          right,
          { type: "reopen", path: "c.md" },
          { type: "reopen", path: "d.md" },
        ),
      ),
    ).toEqual(["a.md", "b.md", "c.md", "d.md"]);
    const split = run(state, { type: "open-to-side", path: "d.md" });
    const others = run(split, {
      type: "close-many",
      path: "a.md",
      which: "others",
    });
    expect(
      editorPanes(others).map(({ tabs }) => tabs.map(({ path }) => path)),
    ).toEqual([["a.md"], ["d.md"]]);
  });
});

describe("folders of tabs", () => {
  it("names the shortest folder that tells same names apart", () => {
    expect([
      ...tabFolders([
        "api/README.md",
        "web/readme.md",
        "one.md",
        "README.md",
        "a/x/plan.md",
        "b/x/plan.md",
      ]),
    ]).toEqual([
      ["api/README.md", "api"],
      ["web/readme.md", "web"],
      ["README.md", "Vault"],
      ["a/x/plan.md", "a/x"],
      ["b/x/plan.md", "b/x"],
    ]);
  });
});
