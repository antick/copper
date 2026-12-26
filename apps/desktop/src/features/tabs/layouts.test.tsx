import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LayoutsDialog } from "@/features/tabs/layouts-dialog";
import {
  editorPanes,
  type SessionState,
  sessionReducer,
} from "@/features/tabs/session-reducer";
import { requestApp } from "@/lib/app-requests";
import { normalizeVaultSession } from "@/lib/copper/settings";
import { normalizeLayouts } from "../../../shared/tab-layouts";

const tab = (path: string) => ({ path, preview: false });
const split: SessionState = {
  tabs: [tab("a.md"), tab("b.md")],
  activePath: "b.md",
  leftCollapsed: false,
  rightCollapsed: false,
  favorites: [],
  split: {
    panes: [{ tabs: [tab("c.md")], activePath: "c.md" }],
    focusedIndex: 1,
  },
};
const paths = (state: SessionState) =>
  editorPanes(state).map((pane) => pane.tabs.map(({ path }) => path));

describe("tab layouts", () => {
  it("brings back tabs and panes, follows new names and leaves out lost files", () => {
    let state = sessionReducer(split, { type: "save-layout", name: "Book" });
    state = sessionReducer(state, {
      type: "rename",
      from: "a.md",
      to: "New/a.md",
    });
    // The names go through the session file and back.
    const saved = normalizeVaultSession({ layouts: state.layouts }).layouts;
    state = sessionReducer(state, {
      type: "restore",
      session: { tabs: ["other.md"], layouts: saved },
    });
    expect(paths(state)).toEqual([["other.md"]]);
    state = sessionReducer(state, {
      type: "open-layout",
      name: "Book",
      exists: () => true,
    });
    expect(paths(state)).toEqual([["c.md"], ["New/a.md", "b.md"]]);
    expect(state.activePath).toBe("b.md");
    state = sessionReducer(state, {
      type: "open-layout",
      name: "Book",
      exists: (path) => path !== "c.md" && path !== "b.md",
    });
    expect(paths(state)).toEqual([["New/a.md"]]);
    // Nothing is left of it, so the open tabs stay.
    expect(
      paths(
        sessionReducer(state, {
          type: "open-layout",
          name: "Book",
          exists: () => false,
        }),
      ),
    ).toEqual([["New/a.md"]]);
  });

  it("drops damaged layouts", () => {
    expect(
      normalizeLayouts([
        null,
        { name: "", panes: [] },
        { name: "A", panes: [{ paths: [1, "a.md"] }], focus: 9 },
        { name: "A", panes: [{ paths: ["b.md"] }], focus: 0 },
      ]),
    ).toEqual([{ name: "A", panes: [{ paths: ["a.md"] }], focus: 0 }]);
  });

  it("saves, opens and deletes from the dialog", () => {
    const calls = { onSave: vi.fn(), onRemove: vi.fn(), onOpen: vi.fn() };
    render(
      <TooltipProvider>
        <LayoutsDialog
          session={sessionReducer(split, { type: "save-layout", name: "Book" })}
          {...calls}
        />
      </TooltipProvider>,
    );
    act(() => requestApp("show-layouts", {}));
    const name = screen.getByRole("textbox", { name: /3 open tabs/ });
    fireEvent.change(name, { target: { value: "Book" } });
    fireEvent.click(screen.getByRole("button", { name: "Replace layout" }));
    expect(calls.onSave).toHaveBeenCalledWith("Book");
    fireEvent.click(
      screen.getByRole("button", { name: "Delete the layout Book" }),
    );
    expect(calls.onRemove).toHaveBeenCalledWith("Book");
    fireEvent.click(screen.getByRole("button", { name: /^Book/ }));
    expect(calls.onOpen).toHaveBeenCalledWith("Book");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
