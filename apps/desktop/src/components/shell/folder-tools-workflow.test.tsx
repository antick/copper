import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runCommand } from "@/app/commands/registry";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
} from "@/components/shell/app-shell-test-harness";
import { setFolderTemplates } from "@/features/templates/folder-template";
import { requestApp } from "@/lib/app-requests";

const mocks = getAppShellMocks();
beforeEach(() => {
  resetAppShellMocks();
  setFolderTemplates({});
  mocks.navigationLayout = "tree";
});

const session = (more: Record<string, unknown>) =>
  mocks.loadSession.mockResolvedValue({
    tabs: [],
    activePath: null,
    leftCollapsed: false,
    rightCollapsed: false,
    favorites: [],
    tasksProjectOrder: [],
    tasksPinnedProjects: [],
    tasksListColumnWidths: {},
    ...more,
  });
const inTree = (name: string) => screen.findByRole("treeitem", { name });
async function menuOf(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.pointer({ keys: "[MouseRight]", target: await inTree(name) });
  return screen.findByRole("menu");
}

describe("locks", () => {
  it("locks a note from its menu and marks it in the tree and tab", async () => {
    const user = userEvent.setup();
    renderShell({ realEditor: true });
    await user.dblClick(await inTree("root-note.md"));
    await screen.findByTestId("copper-editor");
    const menu = await menuOf(user, "root-note.md");
    await user.click(within(menu).getByRole("menuitem", { name: "Lock" }));
    expect(await screen.findByText("This note is locked.")).toBeVisible();
    expect(mocks.locks).toEqual(["root-note.md"]);
    expect(await inTree("root-note.md")).toHaveAccessibleDescription("Locked");
    expect(
      screen.getByRole("tab", { name: /root-note.md, locked/ }),
    ).toBeVisible();
    const text = () => document.querySelector(".cm-content");
    await waitFor(() =>
      expect(text()).toHaveAttribute("contenteditable", "false"),
    );
    // The name can't change either.
    expect(screen.queryByRole("button", { name: "Rename note" })).toBeNull();
    expect(
      screen.getByText(/Other programs can still change it/),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Unlock" }));
    await waitFor(() =>
      expect(text()).toHaveAttribute("contenteditable", "true"),
    );
    expect(screen.queryByText("This note is locked.")).toBeNull();
    await waitFor(() => expect(text()).toHaveFocus());
  });

  it("names the locked folder, and unlocks it from a note inside", async () => {
    const user = userEvent.setup();
    mocks.locks = ["Inbox"];
    renderShell({ realEditor: true });
    await waitFor(async () =>
      expect(await inTree("quick-thought.md")).toHaveAccessibleDescription(
        "Locked",
      ),
    );
    const menu = await menuOf(user, "quick-thought.md");
    await user.click(
      within(menu).getByRole("menuitem", { name: "Unlock folder “Inbox”" }),
    );
    await waitFor(() => expect(mocks.locks).toEqual([]));
    const folder = await menuOf(user, "Inbox");
    await user.click(
      within(folder).getByRole("menuitem", { name: "Lock folder" }),
    );
    await waitFor(() => expect(mocks.locks).toEqual(["Inbox"]));
  });

  it("has commands, and a list with every lock", async () => {
    const user = userEvent.setup();
    mocks.locks = ["Gone/old.md"];
    session({
      tabs: [{ path: "root-note.md", preview: false }],
      activePath: "root-note.md",
    });
    renderShell({ realEditor: true });
    await screen.findByTestId("copper-editor");
    act(() => runCommand("command-palette"));
    await user.type(await screen.findByRole("combobox"), "lock file");
    expect(screen.queryByRole("option", { name: "Unlock file" })).toBeNull();
    await user.click(screen.getByRole("option", { name: "Lock file" }));
    await waitFor(() =>
      expect(mocks.locks).toEqual(["Gone/old.md", "root-note.md"]),
    );
    act(() => runCommand("show-locks"));
    await user.click(
      await screen.findByRole("button", { name: "Unlock Gone/old.md" }),
    );
    await waitFor(() => expect(mocks.locks).toEqual(["root-note.md"]));
    await user.keyboard("{Escape}");
    act(() => runCommand("unlock-file"));
    await waitFor(() => expect(mocks.locks).toEqual([]));
  });

  it("says that the list is damaged instead of empty", async () => {
    mocks.locksError = "locks.json in .copper is damaged";
    renderShell();
    await inTree("root-note.md");
    act(() => runCommand("show-locks"));
    expect(await screen.findByRole("alert")).toHaveTextContent("is damaged");
    expect(screen.queryByText(/Nothing is locked/)).toBeNull();
  });

  it("names locked notes in the review and the message of a rename", async () => {
    const user = userEvent.setup();
    mocks.previewRename.mockResolvedValue({
      review: "current",
      updated: [],
      failed: 0,
      locked: ["Inbox/lease.md"],
    });
    mocks.renameFile.mockResolvedValue({
      path: "new.md",
      updated: [],
      failed: 0,
      locked: ["Inbox/lease.md"],
      undo: "u",
    });
    renderShell();
    const menu = await menuOf(user, "root-note.md");
    await user.click(within(menu).getByRole("menuitem", { name: "Rename" }));
    const field = await screen.findByRole("textbox", { name: "File name" });
    await user.clear(field);
    await user.type(field, "new.md{Enter}");
    const review = await screen.findByRole("dialog", {
      name: "Review link updates",
    });
    expect(review).toHaveTextContent(
      "“Inbox/lease.md” is locked and stays as it is.",
    );
    await user.click(
      within(review).getByRole("button", { name: "Confirm changes" }),
    );
    expect(
      await screen.findByText(
        /Renamed to “new.md”.*“Inbox\/lease.md” is locked/,
      ),
    ).toBeVisible();
  });
});

describe("the template of a folder", () => {
  const template = (path: string) => {
    if (path === "Templates/Meeting.md")
      return "# {{title}}\n\nPeople: {{ask:People}}\n";
    if (path === "Templates/Plain.md") return "Plain {{title}}\n";
    if (path.startsWith("Templates/")) throw new Error("gone");
    return "# Note\n";
  };
  beforeEach(() => {
    mocks.readFile = template;
  });

  it("starts a new note from the nearest folder, after its questions", async () => {
    const user = userEvent.setup();
    session({
      folderTemplates: {
        Inbox: "Templates/Meeting.md",
        Projects: "Templates/Plain.md",
      },
    });
    renderShell();
    const menu = await menuOf(user, "Inbox");
    await user.click(within(menu).getByRole("menuitem", { name: "New note" }));
    await user.type(
      await screen.findByRole("textbox", { name: "File name" }),
      "Monday{Enter}",
    );
    await user.type(
      await screen.findByRole("textbox", { name: "People" }),
      "Ada{Enter}",
    );
    await waitFor(() =>
      expect(mocks.createFile).toHaveBeenCalledWith(
        "demo",
        "Inbox/Monday.md",
        "# Monday\n\nPeople: Ada\n",
      ),
    );
  });

  it.each([
    ["## Agenda\n", "# Meeting: Anna\n\n## Agenda\n"],
    [
      "---\na: 1\n---\n\n## Agenda\n",
      "---\na: 1\n---\n\n# Meeting: Anna\n\n## Agenda\n",
    ],
    ["Notes on {{title}}\n", "Notes on Meeting: Anna\n"],
  ])(
    "keeps a title that a file name can't have, with the template %j",
    async (text, note) => {
      mocks.readFile = () => text;
      session({ folderTemplates: { Inbox: "Templates/Own.md" } });
      renderShell();
      await inTree("Inbox");
      act(() =>
        requestApp("new-note", { title: "Meeting: Anna", folder: "Inbox" }),
      );
      await waitFor(() =>
        expect(mocks.createFile).toHaveBeenCalledWith(
          "demo",
          "Inbox/Meeting Anna.md",
          note,
        ),
      );
    },
  );

  it("adds no note when the questions are left", async () => {
    const user = userEvent.setup();
    session({ folderTemplates: { Inbox: "Templates/Meeting.md" } });
    renderShell();
    const menu = await menuOf(user, "Inbox");
    await user.click(within(menu).getByRole("menuitem", { name: "New note" }));
    await user.type(
      await screen.findByRole("textbox", { name: "File name" }),
      "Monday{Enter}",
    );
    await screen.findByRole("textbox", { name: "People" });
    await user.keyboard("{Escape}");
    expect(await screen.findByText("The template was not used.")).toBeVisible();
    expect(mocks.createFile).not.toHaveBeenCalled();
  });

  it("adds an empty note and says why when the template is gone", async () => {
    const user = userEvent.setup();
    session({ folderTemplates: { Inbox: "Templates/Old.md" } });
    renderShell();
    const menu = await menuOf(user, "Inbox");
    await user.click(within(menu).getByRole("menuitem", { name: "New note" }));
    await user.type(
      await screen.findByRole("textbox", { name: "File name" }),
      "Monday{Enter}",
    );
    await waitFor(() =>
      expect(mocks.createFile).toHaveBeenCalledWith(
        "demo",
        "Inbox/Monday.md",
        "",
      ),
    );
    expect(
      screen.getByText(
        "The template “Templates/Old.md” can’t be read, so the note starts empty.",
      ),
    ).toBeVisible();
  });

  it("is used by the New note command, the palette and the daily note", async () => {
    const user = userEvent.setup();
    mocks.navigationLayout = "note-list";
    session({ folderTemplates: { Projects: "Templates/Plain.md" } });
    renderShell();
    await user.click(await inTree("Projects"));
    act(() => runCommand("new-note"));
    await waitFor(() =>
      expect(mocks.createFile).toHaveBeenLastCalledWith(
        "demo",
        "Projects/Untitled.md",
        "Plain Untitled\n",
      ),
    );
    act(() => runCommand("command-palette"));
    await user.type(await screen.findByRole("combobox"), "Garden: sheds");
    await user.click(
      screen.getByRole("option", { name: /Create note “Garden: sheds”/ }),
    );
    // The whole name stands in the text, also when a file can't have it.
    await waitFor(() =>
      expect(mocks.createFile).toHaveBeenLastCalledWith(
        "demo",
        expect.stringMatching(/^Projects\/Garden/),
        "Plain Garden: sheds\n",
      ),
    );
    act(() => setFolderTemplates({ Daily: "Templates/Plain.md" }));
    act(() => runCommand("daily-note"));
    await waitFor(() =>
      expect(mocks.createFile).toHaveBeenLastCalledWith(
        "demo",
        expect.stringMatching(/^Daily\//),
        expect.stringMatching(/^Plain \d{4}/),
      ),
    );
  });

  it("is chosen in the menu, kept in the session and follows a rename", async () => {
    const user = userEvent.setup();
    session({ folderTemplates: { Projects: "Templates/Old.md" } });
    renderShell();
    const menu = await menuOf(user, "Projects");
    await user.click(
      within(menu).getByRole("menuitem", { name: /Template for new notes…/ }),
    );
    const choice = await screen.findByRole("combobox", { name: "Template" });
    expect(choice).toHaveDisplayValue("Old (missing)");
    await user.selectOptions(choice, "None");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(
      () =>
        expect(mocks.saveSession).toHaveBeenLastCalledWith(
          "demo",
          expect.objectContaining({ folderTemplates: {} }),
        ),
      { timeout: 2000 },
    );
    act(() => setFolderTemplates({ Projects: "Templates/Plain.md" }));
    const again = await menuOf(user, "Projects");
    await user.click(within(again).getByRole("menuitem", { name: "Rename" }));
    const field = await screen.findByRole("textbox", { name: "Folder name" });
    await user.clear(field);
    await user.type(field, "Work{Enter}");
    await waitFor(
      () =>
        expect(mocks.saveSession).toHaveBeenLastCalledWith(
          "demo",
          expect.objectContaining({
            folderTemplates: { Work: "Templates/Plain.md" },
          }),
        ),
      { timeout: 2000 },
    );
  });
});

it("shows a folder as cards, and its new notes go there", async () => {
  const user = userEvent.setup();
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(900);
  renderShell();
  const menu = await menuOf(user, "Inbox");
  await user.click(
    within(menu).getByRole("menuitem", { name: "Show as cards" }),
  );
  const view = await screen.findByRole("region", { name: "Inbox" });
  expect(within(view).getByRole("button", { name: "Cards" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // The notes of the harness are in Trips.
  await user.click(
    await within(view).findByRole("button", { name: "New note" }),
  );
  await waitFor(() =>
    expect(mocks.createFile).toHaveBeenCalledWith(
      "demo",
      "Inbox/Untitled.md",
      "",
    ),
  );
  vi.restoreAllMocks();
});

it("calls the cards of a folder by its new name", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.click(
    within(await menuOf(user, "Projects")).getByRole("menuitem", {
      name: "Show as cards",
    }),
  );
  expect(await screen.findByRole("region", { name: "Projects" })).toBeVisible();
  await user.click(
    within(await menuOf(user, "Projects")).getByRole("menuitem", {
      name: "Rename",
    }),
  );
  const field = await screen.findByRole("textbox", { name: /name/i });
  await user.clear(field);
  await user.type(field, "Work{Enter}");
  expect(await screen.findByRole("region", { name: "Work" })).toBeVisible();
  expect(screen.queryByRole("region", { name: "Projects" })).toBeNull();
});

it("puts a new note of the command into the folder shown as cards", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.click(
    within(await menuOf(user, "Projects")).getByRole("menuitem", {
      name: "Show as cards",
    }),
  );
  await screen.findByRole("region", { name: "Projects" });
  act(() => runCommand("new-note"));
  await waitFor(() =>
    expect(mocks.createFile).toHaveBeenCalledWith(
      "demo",
      "Projects/Untitled.md",
      "",
    ),
  );
});
