import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
} from "@/components/shell/app-shell-test-harness";
import { showNotice } from "@/components/shell/notice";
import { previewDom } from "@/features/editor/extensions/link-previews";
import { takeNoteHeading } from "@/features/editor/note-heading-requests";
import { passageKey } from "@/features/editor/passage-review";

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

describe("a new note in a view of a folder with a template", () => {
  const TEXT = "---\ntags: plan, work\n---\n\n## Agenda\n";
  const addNote = async () => {
    const user = userEvent.setup();
    mocks.readFile = () => TEXT;
    session({
      folderTemplates: { Trips: "Templates/Trip.md" },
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
  };

  it.each([[["plan", 2026]], ["plan, work"], ["plan work"]])(
    "adds the filters of the view to the tags %j",
    async (tags) => {
      mocks.readProperties.mockResolvedValueOnce({
        raw: "",
        body: "",
        values: { tags },
      });
      await addNote();
      await waitFor(() =>
        expect(mocks.updateProperties).toHaveBeenCalledWith(
          "demo",
          "Trips/Untitled.md",
          {
            status: "active",
            tags: ["plan", Array.isArray(tags) ? 2026 : "work", "travel"],
          },
        ),
      );
      expect(mocks.createFile).toHaveBeenCalledWith(
        "demo",
        "Trips/Untitled.md",
        TEXT,
      );
    },
  );

  it("opens the note when its properties can't change", async () => {
    mocks.readProperties.mockRejectedValueOnce(new Error("Invalid line 2"));
    await addNote();
    expect(
      await screen.findByText(/doesn’t have the properties of the view/),
    ).toBeVisible();
    expect(
      await screen.findByRole("tab", { name: /Untitled/ }),
    ).toBeInTheDocument();
  });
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

it.each(["rename", "trash"])(
  "reconciles a folder %s even when search fails",
  async (operation) => {
    const user = userEvent.setup();
    renderShell();
    await user.click(await screen.findByText("Architecture"));
    const tooltip = previewDom(
      {
        vaultId: "demo",
        path: "Projects/architecture.md",
        title: "Pinned",
        folder: "Projects",
        heading: "budget",
        body: document.createDocumentFragment(),
      },
      () => tooltip.remove(),
    );
    document.body.append(tooltip);
    fireEvent.click(within(tooltip).getByText("Pin preview"));
    const pin = screen.getByLabelText("Pinned preview: Pinned");
    const key = (folder: string) =>
      passageKey("demo", `${folder}/architecture.md`);
    const saved = JSON.stringify([
      { id: "source", quote: "Note", from: 2, instruction: "Check" },
    ]);
    localStorage.setItem(key("Projects"), saved);
    expect(screen.getByRole("tab", { name: /architecture.md/i })).toBeVisible();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    try {
      await user.pointer({
        keys: "[MouseRight]",
        target: await screen.findByRole("treeitem", { name: "Projects" }),
      });
      mocks.indexVault.mockRejectedValueOnce(new Error("index busy"));
      if (operation === "trash") {
        await user.click(
          screen.getByRole("menuitem", { name: "Move to Trash…" }),
        );
        expect(await screen.findByText(/search.*refresh/i)).toBeVisible();
        expect(pin).not.toBeInTheDocument();
        expect(localStorage.getItem(key("Projects"))).toBeNull();
        expect(
          screen.queryByRole("tab", { name: /architecture.md/i }),
        ).toBeNull();
      } else {
        localStorage.setItem(key("Work"), "[]");
        mocks.renameFile.mockResolvedValueOnce({
          path: "Work",
          updated: [],
          failed: 0,
          undo: "token",
        });
        await user.click(screen.getByRole("menuitem", { name: "Rename" }));
        const field = await screen.findByRole("textbox", {
          name: "Folder name",
        });
        await user.clear(field);
        await user.type(field, "Work{Enter}");
        expect(
          await screen.findByText(/Renamed to.*annotations.*search.*refresh/i),
        ).toBeVisible();
        expect(localStorage.getItem(key("Work"))).toBe(saved);
        expect(localStorage.getItem(key("Projects"))).toBeNull();
        fireEvent.click(within(pin).getByLabelText("Open to the side"));
        expect(takeNoteHeading("demo", "Work/architecture.md")).toBe("budget");
        mocks.indexVault.mockRejectedValueOnce(new Error("index busy"));
        await user.click(screen.getByRole("button", { name: "Undo" }));
        expect(
          await screen.findByText(/Renamed back.*search.*refresh/i),
        ).toBeVisible();
        expect(localStorage.getItem(key("Projects"))).toBe(saved);
        fireEvent.click(within(pin).getByLabelText("Open to the side"));
        expect(takeNoteHeading("demo", "Projects/architecture.md")).toBe(
          "budget",
        );
      }
      expect(alert).not.toHaveBeenCalled();
    } finally {
      confirm.mockRestore();
      alert.mockRestore();
      localStorage.removeItem(key("Projects"));
      localStorage.removeItem(key("Work"));
      for (const backup of Object.keys(localStorage))
        if (
          backup.startsWith(
            'copper:annotation-backup:["demo","Work/architecture.md",',
          )
        )
          localStorage.removeItem(backup);
    }
  },
);
