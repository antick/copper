import { EditorView } from "@codemirror/view";
import { QueryClient } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";
import { runCommand } from "@/app/commands/registry";
import { queryClient } from "@/app/query-client";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
} from "@/components/shell/app-shell-test-harness";
import { previewDom } from "@/features/editor/extensions/link-previews";
import { fileKeys } from "@/features/editor/file-keys";
import { passageKey, recordAnswer } from "@/features/editor/passage-review";
import { vaultKeys } from "@/features/vault/queries";
import { handleVaultFileSystemEvent } from "@/lib/copper/events";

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

  const left = await screen.findByRole("region", { name: "Editor 1 of 2" });
  const right = screen.getByRole("region", { name: "Editor 2 of 2" });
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
        panes: [
          {
            tabs: [tab("Projects/architecture.md")],
            activePath: "Projects/architecture.md",
          },
        ],
        focusedIndex: 0,
        sizes: null,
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
      panes: [
        {
          tabs: [tab("Projects/architecture.md")],
          activePath: "Projects/architecture.md",
        },
      ],
      focusedIndex: 0,
      sizes: null,
    },
  });
  renderShell();
  const left = await screen.findByRole("region", { name: "Editor 1 of 2" });
  const right = screen.getByRole("region", { name: "Editor 2 of 2" });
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

it("resizes the split from the keyboard and saves the pane sizes", async () => {
  const user = userEvent.setup();
  restore({
    tabs: [tab("Inbox/quick-thought.md")],
    activePath: "Inbox/quick-thought.md",
    notesSplit: {
      panes: [{ tabs: [tab("root-note.md")], activePath: null }],
      focusedIndex: 0,
      sizes: [0.6, 0.4],
    },
  });
  renderShell();
  const divider = await screen.findByRole("separator", {
    name: "Resize editor panes 1 and 2",
  });
  // The saved sizes are restored.
  expect(divider).toHaveAttribute("aria-valuenow", "60");
  const slots = document.querySelectorAll<HTMLElement>(".copper-editor-slot");
  expect(slots[0].style.flexGrow).toBe("0.6");
  divider.focus();
  await user.keyboard("{ArrowLeft}");
  // The left pane shrinks when the divider moves left.
  expect(divider).toHaveAttribute("aria-valuenow", "58");
  await waitFor(() => {
    const split = lastSavedSession()?.notesSplit as { sizes: number[] };
    expect(split.sizes[0]).toBeCloseTo(0.58);
    expect(split.sizes[1]).toBeCloseTo(0.42);
  });
  await user.keyboard("{Home}");
  expect(divider).toHaveAttribute("aria-valuenow", "10");
});

function fakeTransfer() {
  const data = new Map<string, string>();
  return {
    setData: (type: string, value: string) => data.set(type, value),
    getData: (type: string) => data.get(type) ?? "",
    get types() {
      return [...data.keys()];
    },
    effectAllowed: "all",
    dropEffect: "none",
  };
}

function tabPaths(pane: HTMLElement) {
  return within(pane)
    .getAllByRole("tab")
    .map((item) => item.textContent);
}

it("drags tabs between panes and onto an editor", async () => {
  restore({
    tabs: [tab("Inbox/quick-thought.md"), tab("root-note.md")],
    activePath: "Inbox/quick-thought.md",
    notesSplit: {
      panes: [{ tabs: [tab("Projects/architecture.md")], activePath: null }],
      focusedIndex: 0,
      sizes: null,
    },
  });
  renderShell();
  const left = await screen.findByRole("region", { name: "Editor 1 of 2" });
  const right = screen.getByRole("region", { name: "Editor 2 of 2" });

  // Drop a tab on the other pane's tab strip.
  const transfer = fakeTransfer();
  const dragged = within(left).getByRole("tab", { name: /root-note/ });
  fireEvent.dragStart(dragged, { dataTransfer: transfer });
  const target = within(right).getByRole("tab");
  fireEvent.dragOver(target, { dataTransfer: transfer });
  fireEvent.drop(target, { dataTransfer: transfer });
  fireEvent.dragEnd(dragged, { dataTransfer: transfer });
  expect(tabPaths(left)).toEqual(["quick-thought.md"]);
  expect(tabPaths(right)).toEqual(["architecture.md", "root-note.md"]);
  expect(right).toHaveAttribute("data-focused", "true");

  // Drop the left pane's only tab on the right editor: the left pane closes.
  const second = fakeTransfer();
  const last = within(left).getByRole("tab");
  fireEvent.dragStart(last, { dataTransfer: second });
  const editor = right.querySelector(".copper-scroll") as HTMLElement;
  fireEvent.dragOver(editor, { dataTransfer: second });
  expect(editor).toHaveAttribute("data-drop-zone", "into");
  fireEvent.drop(editor, { dataTransfer: second });
  const single = await screen.findByRole("region", { name: "Editor" });
  expect(tabPaths(single)).toEqual([
    "architecture.md",
    "root-note.md",
    "quick-thought.md",
  ]);
  await waitFor(() =>
    expect(lastSavedSession()).toMatchObject({ notesSplit: null }),
  );
});

it("opens a third pane to the side and closes one pane", async () => {
  const user = userEvent.setup();
  restore({
    tabs: [
      tab("Inbox/quick-thought.md"),
      tab("Projects/architecture.md"),
      tab("root-note.md"),
    ],
    activePath: "root-note.md",
  });
  renderShell();
  await screen.findByRole("region", { name: "Editor" });
  await user.keyboard("{Meta>}[Backslash]{/Meta}");
  const first = await screen.findByRole("region", { name: "Editor 1 of 2" });
  await user.click(within(first).getByRole("tab", { name: /architecture/ }));
  await user.keyboard("{Meta>}[Backslash]{/Meta}");
  const panes = await screen.findAllByRole("region", { name: /of 3$/ });
  expect(panes.map(tabPaths)).toEqual([
    ["quick-thought.md"],
    ["architecture.md"],
    ["root-note.md"],
  ]);
  expect(panes[1]).toHaveAttribute("data-focused", "true");

  await user.click(
    within(panes[1]).getByRole("button", { name: "More file actions" }),
  );
  await user.click(screen.getByRole("menuitem", { name: "Close pane" }));
  const remaining = await screen.findAllByRole("region", { name: /of 2$/ });
  expect(remaining.map(tabPaths)).toEqual([
    ["quick-thought.md", "architecture.md"],
    ["root-note.md"],
  ]);
  expect(remaining[0]).toHaveAttribute("data-focused", "true");
});

it("keeps the other pane's editor and mode when a reading pane closes", async () => {
  const user = userEvent.setup();
  restore({
    tabs: [tab("Inbox/quick-thought.md"), tab("Projects/architecture.md")],
    activePath: "Projects/architecture.md",
  });
  renderShell({ realEditor: true });
  await screen.findByRole("region", { name: "Editor" });
  await user.keyboard("{Meta>}[Backslash]{/Meta}");
  const left = await screen.findByRole("region", { name: "Editor 1 of 2" });
  const right = screen.getByRole("region", { name: "Editor 2 of 2" });
  await within(right).findByTestId("copper-editor");
  const rightView = editorView(right);

  // The left pane reads its note, then loses its last tab and closes.
  await user.click(within(left).getByRole("button", { name: "Reading mode" }));
  expect(
    within(left).getByRole("button", { name: "Reading mode" }),
  ).toHaveAttribute("aria-pressed", "true");
  const close = within(left)
    .getByRole("tab")
    .querySelector<HTMLElement>("[data-tab-close]");
  if (!close) throw new Error("The tab has no close button");
  await user.click(close);

  const single = await screen.findByRole("region", { name: "Editor" });
  expect(single).toBe(right);
  expect(tabPaths(single)).toEqual(["architecture.md"]);
  expect(
    within(single).getByRole("button", { name: "Reading mode" }),
  ).toHaveAttribute("aria-pressed", "false");
  expect(editorView(single)).toBe(rightView);
});

it("starts a new pane out of reading mode when it reuses a closed pane's id", async () => {
  const user = userEvent.setup();
  restore({
    tabs: [tab("Inbox/quick-thought.md"), tab("Projects/architecture.md")],
    activePath: "Projects/architecture.md",
  });
  renderShell();
  await screen.findByRole("region", { name: "Editor" });
  await user.keyboard("{Meta>}[Backslash]{/Meta}");
  const right = await screen.findByRole("region", { name: "Editor 2 of 2" });
  expect(right).toHaveAttribute("data-pane-id", "1");
  await user.click(within(right).getByRole("button", { name: "Reading mode" }));

  // Moving the right pane's note back closes the pane; splitting again reuses id 1.
  await user.click(
    within(right).getByRole("button", { name: "More file actions" }),
  );
  await user.click(screen.getByRole("menuitem", { name: "Close pane" }));
  const single = await screen.findByRole("region", { name: "Editor" });
  expect(single).toHaveAttribute("data-pane-id", "0");
  await user.keyboard("{Meta>}[Backslash]{/Meta}");
  const again = await screen.findByRole("region", { name: "Editor 2 of 2" });
  expect(again).toHaveAttribute("data-pane-id", "1");
  expect(
    within(again).getByRole("button", { name: "Reading mode" }),
  ).toHaveAttribute("aria-pressed", "false");
});

it("restores the focused pane position after following another note", async () => {
  const user = userEvent.setup();
  const a = "Inbox/quick-thought.md",
    b = "Projects/architecture.md";
  restore({
    tabs: [tab(a)],
    activePath: a,
    notesSplit: {
      panes: [{ tabs: [tab(b)], activePath: b }],
      focusedIndex: 0,
      sizes: null,
    },
  });
  renderShell({ realEditor: true });
  const right = await screen.findByRole("region", { name: "Editor 2 of 2" });
  await waitFor(() => expect(editorView(right)).toBeTruthy());
  fireEvent.pointerDown(editorView(right).contentDOM);
  expect(right).toHaveAttribute("data-focused", "true");
  editorView(right).scrollDOM.scrollTop = 420;
  await user.click(await screen.findByText("Copper MVP"));
  await user.click(screen.getByRole("button", { name: "Back" }));
  await waitFor(() =>
    expect(
      within(right).getByRole("tab", { name: /architecture.md/i }),
    ).toHaveAttribute("aria-selected", "true"),
  );
  await waitFor(() => expect(editorView(right).scrollDOM.scrollTop).toBe(420));
});

it("opens a pending suggestion in a reading pane and accepts it there", async () => {
  const user = userEvent.setup();
  const a = "Inbox/quick-thought.md",
    b = "Projects/architecture.md";
  restore({
    tabs: [tab(a)],
    activePath: a,
    notesSplit: {
      panes: [{ tabs: [tab(b)], activePath: b }],
      focusedIndex: 0,
      sizes: null,
    },
  });
  mocks.noteText = "Original passage";
  const key = passageKey("demo", b);
  const row = {
    id: crypto.randomUUID(),
    from: 0,
    quote: "Original",
    instruction: "Update",
  };
  localStorage.setItem(key, JSON.stringify([row]));
  recordAnswer(key, row, "Revised");
  try {
    renderShell({ realEditor: true });
    const left = await screen.findByRole("region", { name: "Editor 1 of 2" });
    const right = screen.getByRole("region", { name: "Editor 2 of 2" });
    await user.click(
      within(right).getByRole("button", { name: "Reading mode" }),
    );
    await within(right).findByRole("region", { name: "Reading mode" });
    fireEvent.pointerDown(editorView(left).contentDOM);
    fireEvent.contextMenu(editorView(left).contentDOM);
    await user.click(await screen.findByText("Annotations…"));
    await user.click(await screen.findByText("Open to review"));
    await user.click(await screen.findByRole("button", { name: "Accept" }));
    expect(editorView(right).state.doc.toString()).toBe("Revised passage");
    expect(editorView(left).state.doc.toString()).toBe("Original passage");
    expect(
      within(right).queryByRole("region", { name: "Reading mode" }),
    ).toBeNull();
  } finally {
    localStorage.removeItem(key);
    recordAnswer(key, row, "");
  }
});

it("refreshes an open outline when another pane adds and removes a citation", async () => {
  const a = "Inbox/quick-thought.md",
    b = "Projects/architecture.md";
  mocks.noteText = "## Expenses\n## Other";
  restore({
    tabs: [tab(a)],
    activePath: a,
    notesSplit: {
      panes: [{ tabs: [tab(b)], activePath: b }],
      focusedIndex: 0,
      sizes: null,
    },
  });
  queryClient.clear();
  const shell = renderShell({ realEditor: true, client: queryClient });
  try {
    const right = await screen.findByRole("region", { name: "Editor 2 of 2" });
    await within(right).findByRole("navigation", { name: "Note outline" });
    await waitFor(() =>
      expect(queryClient.getQueryData(fileKeys.backlinks("demo", b))).toEqual(
        [],
      ),
    );
    const view = editorView(right);
    const changed = () =>
      handleVaultFileSystemEvent("demo", { type: "modified", path: a });
    mocks.backlinks = [
      { sourcePath: a, targetRaw: "architecture", targetHeading: "expenses" },
    ];
    await changed();
    expect(
      await within(right).findByLabelText("1 reference to Expenses"),
    ).toBeVisible();
    mocks.backlinks = [];
    await changed();
    await waitFor(() =>
      expect(
        within(right).queryByLabelText("1 reference to Expenses"),
      ).toBeNull(),
    );
    expect(editorView(right)).toBe(view);
  } finally {
    shell.unmount();
    queryClient.clear();
  }
});

it("reuses a visible pinned destination without merging the panes", async () => {
  const a = "Inbox/quick-thought.md",
    b = "Projects/architecture.md";
  mocks.noteText = "## Expenses\n## Other";
  restore({
    tabs: [tab(a)],
    activePath: a,
    notesSplit: {
      panes: [{ tabs: [tab(b)], activePath: b }],
      focusedIndex: 0,
      sizes: null,
    },
  });
  renderShell({ realEditor: true });
  const right = await screen.findByRole("region", { name: "Editor 2 of 2" });
  await waitFor(() => expect(editorView(right)).toBeTruthy());
  const tooltip = previewDom(
    {
      vaultId: "demo",
      path: b,
      title: "Architecture",
      folder: "Projects",
      heading: "other",
      body: document.createDocumentFragment(),
    },
    () => tooltip.remove(),
  );
  document.body.append(tooltip);
  fireEvent.click(within(tooltip).getByText("Pin preview"));
  const pin = screen.getByLabelText("Pinned preview: Architecture");
  fireEvent.click(within(pin).getByLabelText("Open to the side"));
  expect(right).toBeInTheDocument();
  expect(right).toHaveAttribute("data-focused", "true");
  expect(editorView(right).state.selection.main.head).toBe(
    mocks.noteText.length,
  );
});

it("reopens closed tabs only while their notes exist", async () => {
  restore({
    tabs: [tab("root-note.md"), tab("Inbox/quick-thought.md")],
    activePath: "root-note.md",
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderShell({ client });
  const count = (expected: number) =>
    waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(expected));
  await count(2);
  act(() => runCommand("close-other-tabs"));
  await count(1);
  act(() => runCommand("reopen-tab"));
  await count(2);
  act(() => runCommand("close-tab"));
  await count(1);
  mocks.emptyTree = true;
  await act(async () => {
    await client.invalidateQueries({ queryKey: vaultKeys.tree("demo") });
    // Queries tell the components in a task of their own.
    await new Promise((resolve) => setTimeout(resolve));
  });
  act(() => runCommand("reopen-tab"));
  expect(
    await screen.findByText("There is no closed tab to open."),
  ).toBeVisible();
  expect(screen.queryByRole("tab", { name: /quick-thought/ })).toBeNull();
});
