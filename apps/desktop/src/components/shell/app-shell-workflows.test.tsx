import { QueryClient } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runCommand } from "@/app/commands/registry";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
  uniqueNotePathForTest,
} from "@/components/shell/app-shell-test-harness";
import { copper } from "@/lib/copper";

const mocks = getAppShellMocks();
beforeEach(resetAppShellMocks);

describe("AppShell workspace workflows", () => {
  it("opens a note made in the palette while the index is busy", async () => {
    const user = userEvent.setup();
    const index = vi
      .spyOn(copper.search, "indexFile")
      .mockRejectedValue(new Error("database is locked"));
    const alert = vi.spyOn(window, "alert").mockImplementation(() => undefined);
    renderShell();
    await screen.findByText("Copper MVP");
    act(() => runCommand("command-palette"));
    await user.type(await screen.findByRole("combobox"), "Garden sheds");
    await user.click(
      screen.getByRole("option", { name: /Create note “Garden sheds”/ }),
    );
    expect(
      await screen.findByRole("tab", { name: /Garden sheds/ }),
    ).toBeVisible();
    expect(alert).not.toHaveBeenCalled();
    index.mockRestore();
    alert.mockRestore();
  });

  it("opens the indexed path literally even when a shorter note matches before #", async () => {
    const user = userEvent.setup();
    mocks.journalEntries = [
      {
        id: "20261220-090000-aaaa",
        path: ".copper/journal/entries/2026/12/20261220-090000-aaaa.md",
        body: "[[Quarterly review#Agenda]]",
        created: "2026-12-20T09:00:00Z",
        updated: "2026-12-20T09:00:00Z",
        pinned: false,
        archived: false,
        tags: [],
        openTasks: 0,
        doneTasks: 0,
        hash: "original",
      },
    ];
    mocks.notePathByTitle.mockResolvedValueOnce("Projects/architecture#2.md");
    renderShell();
    await screen.findByText("Architecture");
    await user.click(screen.getByRole("button", { name: "Journal" }));
    await user.click(
      await screen.findByRole("button", { name: "Quarterly review#Agenda" }),
    );
    expect(mocks.notePathByTitle).toHaveBeenCalledWith(
      "demo",
      "Quarterly review",
    );
    expect(await screen.findByRole("tab")).toHaveTextContent(
      "architecture#2.md",
    );
  });

  it.each(["reopen", "rebuild"])(
    "refreshes recently cached Journal entries and warnings after %s",
    async (mode) => {
      const user = userEvent.setup();
      const client = new QueryClient({
        defaultOptions: { queries: { staleTime: 30000, retry: false } },
      });
      mocks.journalProblems = [{ path: "broken.md", reason: "Malformed" }];
      const first = renderShell({ client });
      await user.click(await screen.findByRole("button", { name: "Journal" }));
      await screen.findByText("1 Journal file couldn’t be read");
      await screen.findByText("Your Journal is empty");
      mocks.journalEntries = [
        {
          id: "20261220-090000-aaaa",
          path: ".copper/journal/entries/2026/12/20261220-090000-aaaa.md",
          body: "Changed outside Copper",
          created: "2026-12-20T09:00:00Z",
          updated: "2026-12-20T09:00:00Z",
          pinned: false,
          archived: false,
          tags: [],
          openTasks: 0,
          doneTasks: 0,
          hash: "updated",
        },
      ];
      mocks.journalProblems = [];
      if (mode === "reopen") {
        first.unmount();
        renderShell({ client });
        await user.click(
          await screen.findByRole("button", { name: "Journal" }),
        );
      } else {
        await user.click(screen.getByRole("button", { name: "Open settings" }));
        await user.click(
          await screen.findByRole("button", { name: "Search & Indexing" }),
        );
        await user.click(screen.getByRole("button", { name: "Rebuild index" }));
        await screen.findByText("Indexed 2 Markdown files.");
        await user.click(screen.getByRole("button", { name: "Back to notes" }));
      }
      expect(await screen.findByText("Changed outside Copper")).toBeVisible();
      expect(screen.queryByText("1 Journal file couldn’t be read")).toBeNull();
    },
  );

  it.each(["quick", "search", "pin", "create"])(
    "shows Notes when using %s from Journal",
    async (action) => {
      const user = userEvent.setup();
      renderShell();
      await screen.findByText("Architecture");
      await user.click(screen.getByRole("button", { name: "Journal" }));
      await screen.findByText("Your Journal is empty");
      if (action === "create") {
        await user.keyboard("{Control>}n{/Control}");
        await waitFor(() =>
          expect(mocks.createFile).toHaveBeenCalledWith(
            "demo",
            "Untitled.md",
            "",
          ),
        );
      } else if (action === "quick") {
        await user.keyboard("{Control>}p{/Control}");
        await user.click(await screen.findByText("Architecture"));
      } else {
        await user.keyboard("{Control>}{Shift>}f{/Shift}{/Control}");
        const dialog = await screen.findByRole("dialog", {
          name: "Search Vault",
        });
        const result = await within(dialog).findByText("Architecture");
        if (action === "pin") await user.dblClick(result);
        else {
          await user.click(result);
          await user.keyboard("{Escape}");
        }
      }
      const tab = await screen.findByRole("tab");
      expect(tab).toHaveTextContent(
        action === "create" ? "Untitled.md" : "architecture.md",
      );
      expect(tab).toHaveAttribute(
        "data-preview",
        String(action === "search" || action === "quick"),
      );
    },
  );

  it("does not queue a rename from Journal and still allows F2 in Notes", async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(await screen.findByText("Architecture"));
    await user.click(screen.getByRole("button", { name: "Journal" }));
    await screen.findByText("Your Journal is empty");
    await user.keyboard("{Control>}k{/Control}");
    const palette = await screen.findByRole("dialog", {
      name: "Command palette",
    });
    expect(within(palette).queryByText("Rename file")).toBeNull();
    await user.keyboard("{Escape}");
    await user.keyboard("{F2}");
    await user.click(screen.getByRole("button", { name: "Notes" }));
    await screen.findByLabelText("Editor");
    expect(screen.queryByRole("dialog", { name: "Rename file" })).toBeNull();
    await user.keyboard("{F2}");
    expect(
      await screen.findByRole("dialog", { name: "Rename file" }),
    ).toBeVisible();
  });

  it("restores a hidden source tab without adding it to the Notes tree", async () => {
    const source = ".copper/tasks/issues/COPP-1-board.md";
    mocks.loadSession.mockResolvedValueOnce({
      tabs: [{ path: source, preview: false }],
      activePath: source,
      workspaceMode: "notes",
    });
    renderShell({ realEditor: true });
    expect(
      await screen.findByRole("textbox", { name: "Markdown editor" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Open in Tasks" })).toBeVisible();
    expect(document.querySelector(".cm-lineNumbers")).not.toBeNull();
    expect(screen.queryByRole("treeitem", { name: /COPP-1/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Favorite note" })).toBeNull();
  });

  it("opens a hidden issue source from its action menu", async () => {
    const user = userEvent.setup();
    renderShell({ realEditor: true });
    await user.click(await screen.findByRole("button", { name: "Tasks" }));
    const row = await screen.findByRole("button", { name: /COPP-1/ });
    await user.pointer({ keys: "[MouseRight]", target: row });
    await user.click(
      await screen.findByRole("menuitem", { name: "Edit source" }),
    );
    expect(
      await screen.findByRole("textbox", { name: "Markdown editor" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Open in Tasks" })).toBeVisible();
    expect(document.querySelector(".cm-lineNumbers")).not.toBeNull();
    expect(
      screen.queryByRole("button", { name: "Favorite note" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open in Tasks" }));
    expect(await screen.findByLabelText("Issue title")).toHaveValue(
      "Fast board",
    );
  });

  it("persists note-list visibility and removes a collapsed sidebar from the pane grid", async () => {
    const user = userEvent.setup();
    renderShell();

    await screen.findByLabelText("Vault navigation");
    const editor = screen.getByLabelText("Editor");
    await user.click(
      within(editor).getByRole("button", { name: "Hide note list" }),
    );
    await waitFor(() =>
      expect(screen.queryByLabelText("Note list")).not.toBeInTheDocument(),
    );
    expect(mocks.navigationLayout).toBe("tree");
    expect(
      within(editor).getByRole("button", { name: "Show note list" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Hide left sidebar" }));
    expect(screen.queryByLabelText("Vault navigation")).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Show left sidebar" }),
    ).toHaveLength(1);
    expect(document.querySelector(".copper-pane-left")).toBeNull();
    expect(
      document.querySelectorAll(".copper-panes > .copper-resizer"),
    ).toHaveLength(0);
  });

  it("gates Markdown-only chrome for source files and keeps exact filenames", async () => {
    const user = userEvent.setup();
    mocks.navigationLayout = "tree";
    renderShell();

    await user.click(await screen.findByRole("treeitem", { name: "app.ts" }));
    const editor = screen.getByLabelText("Editor");
    expect(within(editor).getByRole("tab")).toHaveTextContent("app.ts");
    expect(
      editor
        .querySelector(".copper-header-row")
        ?.contains(within(editor).getByRole("tablist")),
    ).toBe(true);
    expect(editor.querySelector(".copper-crumb")).toBeNull();
    expect(editor.querySelector(".copper-save-indicator")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Favorite note" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Toggle source" }),
    ).not.toBeInTheDocument();
    expect(within(editor).getByRole("heading", { name: "app" })).toBeVisible();
    expect(screen.queryByLabelText("Properties")).not.toBeInTheDocument();
    expect(screen.queryByText("Copy wikilink")).not.toBeInTheDocument();
  });

  it("clears folder scope when returning to All Notes", async () => {
    const user = userEvent.setup();
    renderShell();

    const projects = await within(
      await screen.findByLabelText("Vault navigation"),
    ).findByText("Projects");
    await user.click(projects);
    expect(screen.getByLabelText("Note list")).toHaveAccessibleName(
      "Note list",
    );
    expect(document.querySelector(".copper-pane-title")).toHaveTextContent(
      "Projects",
    );
    expect(screen.queryByText("Copper MVP")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /All Notes/ }));
    expect(document.querySelector(".copper-pane-title")).toHaveTextContent(
      "All Notes",
    );
    expect(await screen.findByText("Copper MVP")).toBeInTheDocument();
    expect(projects.closest("[role=treeitem]")).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  it("keeps root creation available when the Vault is empty", async () => {
    const user = userEvent.setup();
    mocks.emptyTree = true;
    renderShell();

    expect(await screen.findByText("This Vault is empty.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Add to Vault" }));
    await user.click(screen.getByRole("menuitem", { name: "New note" }));
    expect(mocks.createFile).toHaveBeenCalledWith("demo", "Untitled.md", "");

    await user.click(screen.getByRole("button", { name: "Add to Vault" }));
    await user.click(screen.getByRole("menuitem", { name: "New folder" }));
    await user.type(
      await screen.findByRole("textbox", { name: "Folder name" }),
      "Projects{Enter}",
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "New folder" })).toBeNull(),
    );
    expect(mocks.createFolder).toHaveBeenCalledWith("demo", "Projects");
  });

  it("creates a collision-safe note in the selected ordinary folder", async () => {
    const user = userEvent.setup();
    renderShell();

    await user.click(
      await within(await screen.findByLabelText("Vault navigation")).findByText(
        "Projects",
      ),
    );

    await user.click(screen.getByRole("button", { name: "Add to Vault" }));
    await user.click(screen.getByRole("menuitem", { name: "New note" }));
    expect(mocks.createFile).toHaveBeenCalledWith("demo", "Untitled.md", "");

    await user.click(screen.getByRole("button", { name: "New note" }));
    expect(mocks.createFile).toHaveBeenCalledWith(
      "demo",
      "Projects/Untitled.md",
      "",
    );
  });

  it("chooses deterministic root and folder note paths", () => {
    const existing = new Set([
      "Untitled.md",
      "Untitled 2.md",
      "Projects/Untitled.md",
    ]);
    expect(uniqueNotePathForTest(existing)).toBe("Untitled 3.md");
    expect(uniqueNotePathForTest(existing, "Projects")).toBe(
      "Projects/Untitled 2.md",
    );
  });

  it("keeps Git publish as the leading status-bar control", async () => {
    mocks.gitStatus = {
      kind: "git",
      branch: "main",
      host: "github",
      dirtyCount: 2,
      ahead: 0,
      behind: 0,
      noteCount: 2,
      paths: ["a.md", "b.md"],
      blockReason: null,
    };
    renderShell();
    const status = await screen.findByRole("contentinfo");
    const git = await screen.findByRole("button", {
      name: "Review 2 Git changes",
    });
    expect(status.contains(git)).toBe(true);
    expect(status.firstElementChild).toBe(git);
    expect(status).not.toHaveTextContent("Demo Vault");
    expect(
      within(screen.getByLabelText("Editor")).queryByRole("button", {
        name: "Up to date",
      }),
    ).toBeNull();
  });

  it("shows a document title, pinned filenames, and an instant settings overlay", async () => {
    const user = userEvent.setup();
    renderShell();
    const navigation = await screen.findByLabelText("Vault navigation");
    await user.click(await screen.findByText("Copper MVP"));
    const editor = screen.getByLabelText("Editor");
    expect(
      within(editor).getByRole("heading", { name: "copper" }),
    ).toBeVisible();
    expect(
      within(editor).queryByRole("button", { name: "Toggle source" }),
    ).toBeNull();
    await user.click(
      within(editor).getByRole("button", { name: "Favorite note" }),
    );
    expect(within(navigation).getByText("copper.md")).toBeVisible();
    await user.click(
      within(navigation).getByRole("button", { name: /Favorites/ }),
    );
    expect(await screen.findByText("Copper MVP")).toBeInTheDocument();
    await user.click(
      within(editor).getByRole("button", { name: "More file actions" }),
    );
    expect(screen.getByRole("menuitem", { name: "Show source" })).toBeVisible();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Open settings" }));
    expect(screen.getByRole("heading", { name: "Settings" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Open settings" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Notes" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(
      screen.getByRole("button", { name: "Appearance" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Editor")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to notes" }));
    expect(
      screen.queryByRole("heading", { name: "Settings" }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Editor")).toBeInTheDocument();
  });

  it("switches the rail to Tasks without adding Git or AI chrome", async () => {
    const user = userEvent.setup();
    renderShell();
    await screen.findByText("Notes", { selector: ".copper-vault-name" });
    await user.click(screen.getByRole("button", { name: "Tasks" }));
    expect(screen.getByRole("button", { name: "Tasks" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Notes" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(
      await screen.findByRole("button", { name: "Projects" }),
    ).toBeInTheDocument();
    expect(document.querySelector(".copper-title-region")).not.toBeNull();
    expect(
      screen.getByRole("button", { name: "Hide left sidebar" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Fast board")).toBeInTheDocument();
    expect(screen.queryByText(/Claude/i)).toBeNull();
    expect(
      document.querySelector("[data-workspace-mode='tasks']"),
    ).not.toBeNull();
    expect(
      screen.getByText("Tasks", { selector: ".copper-vault-name" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show list" }));
    expect(screen.getByRole("cell", { name: "COPP-1" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Filter: Any status/ }),
    ).toBeInTheDocument();
  });

  it("does not show fake Git, AI, or Contribute chrome without Vault-root Git", async () => {
    renderShell();
    await screen.findByText("Notes", { selector: ".copper-vault-name" });
    expect(screen.queryByRole("button", { name: /Push/i })).toBeNull();
    expect(screen.queryByText(/GitHub/i)).toBeNull();
    expect(screen.queryByText(/Contribute/i)).toBeNull();
    expect(screen.queryByText(/Claude/i)).toBeNull();
    expect(screen.queryByText(/branch/i)).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "More file actions" }),
    );
    expect(screen.queryByRole("menuitem", { name: /Git|Push/i })).toBeNull();
    expect(
      screen.getByRole("menuitem", { name: "Rename file" }),
    ).toBeInTheDocument();
  });
});
