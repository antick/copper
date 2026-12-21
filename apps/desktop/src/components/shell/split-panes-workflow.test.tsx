import { EditorView } from "@codemirror/view";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
} from "@/components/shell/app-shell-test-harness";

const mocks = getAppShellMocks();
beforeEach(resetAppShellMocks);

const tab = (path: string) => ({ path, preview: false });
const baseSession = {
  leftCollapsed: false,
  rightCollapsed: true,
  favorites: [],
  tasksProjectOrder: [],
  tasksPinnedProjects: [],
  tasksListColumnWidths: {},
};

function restore(session: Record<string, unknown>) {
  mocks.loadSession.mockResolvedValue({ ...baseSession, ...session });
}

function editorView(pane: HTMLElement) {
  const editor = pane.querySelector(".cm-editor");
  const view = editor ? EditorView.findFromDOM(editor as HTMLElement) : null;
  if (!view) throw new Error("CodeMirror view was not mounted");
  return view;
}

function lastSavedSession() {
  const calls = mocks.saveSession.mock.calls as unknown as [
    string,
    Record<string, unknown>,
  ][];
  return calls.at(-1)?.[1];
}

it("opens a note to the side, moves focus between panes and closes the split", async () => {
  const user = userEvent.setup();
  restore({
    tabs: [tab("Inbox/quick-thought.md"), tab("Projects/architecture.md")],
    activePath: "Projects/architecture.md",
  });
  renderShell({ realEditor: true });
  const single = await screen.findByRole("region", { name: "Editor" });
  await within(single).findByTestId("copper-editor");

  await user.click(
    within(single).getByRole("button", { name: "More file actions" }),
  );
  await user.click(screen.getByRole("menuitem", { name: "Open to the side" }));

  const left = await screen.findByRole("region", { name: "Left editor" });
  const right = screen.getByRole("region", { name: "Right editor" });
  expect(right).toHaveAttribute("data-focused", "true");
  expect(left).toHaveAttribute("data-focused", "false");
  expect(within(right).getByRole("tab")).toHaveTextContent("architecture.md");
  expect(within(left).getByRole("tab")).toHaveTextContent("quick-thought.md");
  await within(left).findByTestId("copper-editor");
  await within(right).findByTestId("copper-editor");
  const leftEditor = left.querySelector(".cm-editor");
  const rightView = editorView(right);

  // Typing in one pane and focusing the other saves normally.
  rightView.dispatch({
    changes: { from: rightView.state.doc.length, insert: "right pane edit" },
  });
  await user.click(within(left).getByTestId("copper-editor"));
  expect(left).toHaveAttribute("data-focused", "true");
  expect(right).toHaveAttribute("data-focused", "false");
  // Focus changes keep both editors mounted.
  expect(left.querySelector(".cm-editor")).toBe(leftEditor);
  expect(editorView(right)).toBe(rightView);
  await waitFor(() =>
    expect(mocks.saveFile).toHaveBeenCalledWith(
      "demo",
      "Projects/architecture.md",
      expect.stringContaining("right pane edit"),
      "revision",
    ),
  );
  expect(screen.queryByText(/changed on disk/i)).not.toBeInTheDocument();

  await waitFor(() =>
    expect(lastSavedSession()).toMatchObject({
      tabs: [tab("Inbox/quick-thought.md")],
      activePath: "Inbox/quick-thought.md",
      notesSplit: {
        tabs: [tab("Projects/architecture.md")],
        activePath: "Projects/architecture.md",
        side: "right",
      },
    }),
  );

  await user.click(
    within(left).getByRole("button", { name: "More file actions" }),
  );
  await user.click(screen.getByRole("menuitem", { name: "Close split" }));
  const merged = await screen.findByRole("region", { name: "Editor" });
  expect(
    within(merged)
      .getAllByRole("tab")
      .map((item) => item.textContent),
  ).toEqual(["quick-thought.md", "architecture.md"]);
  await waitFor(() =>
    expect(lastSavedSession()).toMatchObject({ notesSplit: null }),
  );
});

it("restores a saved split and focuses the pane that already shows a note", async () => {
  const user = userEvent.setup();
  restore({
    tabs: [tab("Inbox/quick-thought.md")],
    activePath: "Inbox/quick-thought.md",
    notesSplit: {
      tabs: [tab("Projects/architecture.md")],
      activePath: "Projects/architecture.md",
      side: "right",
    },
  });
  renderShell();
  const left = await screen.findByRole("region", { name: "Left editor" });
  const right = screen.getByRole("region", { name: "Right editor" });
  expect(left).toHaveAttribute("data-focused", "true");

  // The note list opens an already visible note in its own pane.
  await user.click(await screen.findByText("Architecture"));
  expect(right).toHaveAttribute("data-focused", "true");
  expect(within(left).getAllByRole("tab")).toHaveLength(1);
  expect(within(right).getAllByRole("tab")).toHaveLength(1);
});

it("only offers Open to the side when a pane has another tab", async () => {
  const user = userEvent.setup();
  restore({
    tabs: [tab("Inbox/quick-thought.md")],
    activePath: "Inbox/quick-thought.md",
  });
  renderShell();
  const pane = await screen.findByRole("region", { name: "Editor" });
  await user.click(
    within(pane).getByRole("button", { name: "More file actions" }),
  );
  expect(
    screen.getByRole("menuitem", { name: "Open to the side" }),
  ).toHaveAttribute("aria-disabled", "true");
  expect(
    screen.queryByRole("menuitem", { name: "Close split" }),
  ).not.toBeInTheDocument();
});

it("resizes the split from the keyboard", async () => {
  const user = userEvent.setup();
  restore({
    tabs: [tab("Inbox/quick-thought.md")],
    activePath: "Inbox/quick-thought.md",
    notesSplit: { tabs: [tab("root-note.md")], side: "right" },
  });
  renderShell();
  const divider = await screen.findByRole("separator", {
    name: "Resize editor panes",
  });
  divider.focus();
  document.documentElement.style.setProperty("--split-pane-width", "400px");
  await user.keyboard("{ArrowLeft}");
  // The right pane grows when the divider moves left.
  expect(
    document.documentElement.style.getPropertyValue("--split-pane-width"),
  ).toBe("416px");
  document.documentElement.style.removeProperty("--split-pane-width");
});
