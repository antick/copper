import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
} from "@/components/shell/app-shell-test-harness";
import { showNotice } from "@/components/shell/notice";
import { previewDom } from "@/features/editor/extensions/link-previews";
import { takeNoteHeading } from "@/features/editor/note-heading-requests";

const mocks = getAppShellMocks();
beforeEach(() => {
  resetAppShellMocks();
  mocks.updateProperties.mockClear();
  mocks.moveNote.mockClear();
  showNotice(null);
});

const session = (extra: Record<string, unknown>) =>
  mocks.loadSession.mockResolvedValueOnce({
    tabs: [],
    activePath: null,
    leftCollapsed: false,
    rightCollapsed: false,
    favorites: [],
    tasksProjectOrder: [],
    tasksPinnedProjects: [],
    tasksListColumnWidths: {},
    ...extra,
  });

it("says how many links a rename changed and takes the rename back", async () => {
  const user = userEvent.setup();
  mocks.previewRename.mockResolvedValueOnce({
    review: "reviewed",
    examples: [{ before: "[[copper]]", after: "[[Plan]]" }],
    updated: ["a.md", "b.md"],
    failed: 0,
  });
  mocks.renameFile.mockResolvedValueOnce({
    undo: "undo-token",
    path: "Inbox/Plan.md",
    updated: ["a.md", "b.md"],
    failed: 0,
  });
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  const tooltip = previewDom(
    {
      vaultId: "demo",
      path: "Inbox/copper.md",
      title: "Copper",
      folder: "Inbox",
      heading: "budget",
      body: document.createDocumentFragment(),
    },
    () => tooltip.remove(),
  );
  document.body.append(tooltip);
  fireEvent.click(within(tooltip).getByText("Pin preview"));
  const pin = screen.getByLabelText("Pinned preview: Copper");
  function openPin(path: string) {
    fireEvent.click(within(pin).getByLabelText("Open to the side"));
    expect(takeNoteHeading("demo", path)).toBe("budget");
  }
  await user.click(await screen.findByRole("button", { name: "Rename note" }));
  const title = await screen.findByRole("textbox", { name: "Note title" });
  await user.clear(title);
  await user.type(title, "Plan{Enter}");
  expect(await screen.findByText("a.md")).toBeVisible();
  expect(screen.getByText("[[copper]]")).toBeVisible();
  expect(screen.getByText("[[Plan]]")).toBeVisible();
  expect(mocks.renameFile).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Confirm changes" }));
  expect(await screen.findByText(/Updated links in 2 notes/)).toBeVisible();
  openPin("Inbox/Plan.md");
  await user.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() =>
    expect(mocks.renameFile).toHaveBeenLastCalledWith(
      "demo",
      "Inbox/Plan.md",
      "Inbox/copper.md",
      { undo: "undo-token" },
    ),
  );
  expect(await screen.findByText("Renamed back to “copper.md”.")).toBeVisible();
  openPin("Inbox/copper.md");
});

it("says when a rename could not look for links", async () => {
  const user = userEvent.setup();
  mocks.renameFile.mockResolvedValueOnce({
    path: "Inbox/Plan.md",
    updated: [],
    failed: 0,
    unchecked: true,
  });
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  await user.click(await screen.findByRole("button", { name: "Rename note" }));
  const title = await screen.findByRole("textbox", { name: "Note title" });
  await user.clear(title);
  await user.type(title, "Plan{Enter}");
  expect(
    await screen.findByText(/couldn’t check the links in other notes/),
  ).toBeVisible();
});

it("shows a saved view as a board and moves a note to another column", async () => {
  const user = userEvent.setup();
  session({
    savedSearches: [{ id: "s", name: "Plans", query: "", view: "board" }],
  });
  renderShell();
  await user.click(await screen.findByRole("button", { name: /Plans/ }));
  const active = await screen.findByRole("region", { name: "active" });
  expect(within(active).getByText("Lisbon")).toBeVisible();
  await user.click(within(active).getByRole("button", { name: "Move Lisbon" }));
  await user.click(await screen.findByRole("menuitem", { name: "done" }));
  await waitFor(() =>
    expect(mocks.moveNote).toHaveBeenCalledWith(
      "demo",
      "Trips/Lisbon.md",
      "status",
      "done",
    ),
  );
});

it("filters a table, opens a note from it and comes back", async () => {
  const user = userEvent.setup();
  session({
    savedSearches: [{ id: "s", name: "Plans", query: "", view: "table" }],
  });
  renderShell();
  await user.click(await screen.findByRole("button", { name: /Plans/ }));
  const table = await screen.findByRole("table");
  expect(within(table).getAllByRole("row")).toHaveLength(3);
  await user.click(screen.getByRole("button", { name: "Filter" }));
  await user.type(
    screen.getByRole("combobox", { name: "Filter 1 value" }),
    "done",
  );
  // Nothing matches halfway through the word, so the table comes back new.
  await waitFor(() =>
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(
      2,
    ),
  );
  await user.click(screen.getByRole("button", { name: "Porto" }));
  expect(await screen.findByRole("heading", { name: "Porto" })).toBeVisible();
  expect(screen.queryByRole("table")).toBeNull();
  // The list of the same view stays beside the note.
  await user.click(screen.getByRole("button", { name: "Table" }));
  expect(await screen.findByRole("table")).toBeVisible();
});

it("creates a note that matches the filters of a view", async () => {
  const user = userEvent.setup();
  session({
    savedSearches: [
      {
        id: "s",
        name: "Plans",
        query: "",
        view: "table",
        filters: [
          { property: "folder", test: "is", value: "Trips" },
          { property: "status", test: "is", value: "active" },
          { property: "tags", test: "is", value: "travel" },
        ],
      },
    ],
  });
  renderShell();
  await user.click(await screen.findByRole("button", { name: /Plans/ }));
  await screen.findByRole("table");
  await user.click(screen.getByRole("button", { name: "New note" }));
  await waitFor(() =>
    expect(mocks.createFile).toHaveBeenCalledWith(
      "demo",
      "Trips/Untitled.md",
      '---\n"status": "active"\ntags: ["travel"]\n---\n\n',
    ),
  );
});

it("gives a folder an icon and color that the session remembers", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.pointer({
    keys: "[MouseRight]",
    target: await screen.findByRole("treeitem", { name: "Projects" }),
  });
  await user.click(screen.getByRole("menuitem", { name: "Icon and color…" }));
  await user.click(await screen.findByRole("radio", { name: "Green" }));
  await user.click(screen.getByRole("radio", { name: "Rocket" }));
  await waitFor(
    () =>
      expect(mocks.saveSession).toHaveBeenLastCalledWith(
        "demo",
        expect.objectContaining({
          folderStyles: { Projects: { icon: "rocket", color: "green" } },
        }),
      ),
    { timeout: 2000 },
  );
});

it("cancels a link review before the rename is sent", async () => {
  const user = userEvent.setup();
  mocks.previewRename.mockResolvedValueOnce({
    review: "current",
    updated: ["a.md"],
    failed: 0,
  });
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  await user.click(await screen.findByRole("button", { name: "Rename note" }));
  const title = await screen.findByRole("textbox", { name: "Note title" });
  await user.clear(title);
  await user.type(title, "Plan{Enter}");
  await user.click(await screen.findByRole("button", { name: "Cancel" }));
  expect(mocks.renameFile).not.toHaveBeenCalled();
  expect(await screen.findByRole("heading", { name: "copper" })).toBeVisible();
});
