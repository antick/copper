import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerCommand } from "@/app/commands/registry";
import { CommandMenu } from "@/components/ui/command-menu";

const notes = [
  { path: "Work/plan.md", title: "Project plan" },
  { path: "ideas.md", title: "Ideas" },
];
let stop: (() => void)[] = [];
beforeEach(() => {
  stop = [];
});
afterEach(() => {
  for (const end of stop) end();
});

function show(props: Partial<Parameters<typeof CommandMenu>[0]> = {}) {
  const mocks = {
    onClose: vi.fn(),
    onOpenNote: vi.fn(),
    onCreateNote: vi.fn(),
  };
  const all = { ...mocks, ...props };
  render(<CommandMenu open canRenameFile={false} notes={notes} {...all} />);
  return mocks;
}
const groups = () =>
  screen.getAllByRole("group").map((group) => group.getAttribute("aria-label"));
const selected = () => screen.getByRole("option", { selected: true });

describe("command palette", () => {
  it("puts the group asked for first", () => {
    show({ first: "notes" });
    expect(groups()).toEqual(["Recent notes", "Commands"]);
  });

  it("moves with the arrow keys, wraps and runs the selected item", async () => {
    const user = userEvent.setup();
    const { onOpenNote, onClose } = show({ first: "notes" });
    expect(selected()).toHaveTextContent("Project plan");
    await user.keyboard("{ArrowDown}");
    expect(selected()).toHaveTextContent("Ideas");
    expect(screen.getByRole("combobox")).toHaveAttribute(
      "aria-activedescendant",
      selected().id,
    );
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(selected()).toBe(screen.getAllByRole("option").at(-1));
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onOpenNote).toHaveBeenCalledWith("Work/plan.md", "here");
    expect(onClose).toHaveBeenCalled();
  });

  it("opens a note in a kept tab or to the side with a modifier", async () => {
    const user = userEvent.setup();
    const { onOpenNote } = show({ first: "notes" });
    expect(screen.getByText("New tab")).toBeVisible();
    await user.keyboard("{Control>}{Enter}{/Control}");
    await user.keyboard("{Alt>}{Enter}{/Alt}");
    expect(onOpenNote.mock.calls).toEqual([
      ["Work/plan.md", "tab"],
      ["Work/plan.md", "side"],
    ]);
  });

  it("finds notes by title and by their text, each once", async () => {
    const user = userEvent.setup();
    const searchText = vi.fn(async () => [
      { path: "Work/plan.md", title: "Project plan", snippet: "the plan" },
      { path: "log.md", title: "Log", snippet: "changed the plan today" },
    ]);
    show({ searchText });
    await user.type(screen.getByRole("combobox"), "plan");
    const text = await screen.findByRole("group", { name: "In notes" });
    expect(within(text).getAllByRole("option")).toHaveLength(1);
    expect(text).toHaveTextContent("changed the plan today");
    expect(screen.getByRole("group", { name: "Notes" })).toHaveTextContent(
      "Project plan",
    );
  });

  it("drops text matches that belong to an older query", async () => {
    const user = userEvent.setup();
    let answer: (hits: typeof notes) => void = () => undefined;
    show({
      searchText: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    await user.type(screen.getByRole("combobox"), "old");
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    await user.type(screen.getByRole("combobox"), "er");
    await act(async () =>
      answer([{ ...notes[0], snippet: "old text" } as never]),
    );
    expect(screen.queryByText("old text")).toBeNull();
  });

  it("creates a note from the query", async () => {
    const user = userEvent.setup();
    const { onCreateNote } = show();
    await user.type(screen.getByRole("combobox"), "Winter trip{Enter}");
    expect(onCreateNote).toHaveBeenCalledWith("Winter trip");
  });

  it("shows only commands after >", async () => {
    const user = userEvent.setup();
    const run = vi.fn();
    stop.push(registerCommand("settings", run));
    show({ first: "notes" });
    await user.type(screen.getByRole("combobox"), ">settings");
    expect(groups()).toEqual(["Commands"]);
    await user.keyboard("{Enter}");
    expect(run).toHaveBeenCalledOnce();
  });
});
