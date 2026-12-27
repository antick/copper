import { EditorView } from "@codemirror/view";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
} from "@/components/shell/app-shell-test-harness";
import {
  chooseDelimiter,
  delimiterOf,
} from "@/features/data-files/csv-delimiter";
import { NOTE_MOVED_EVENT, type NoteMoved } from "@/features/editor/note-moved";
import { passageKey } from "@/features/editor/passage-review";
import * as recording from "@/features/editor/recording";
import { flushOpenDocuments } from "@/lib/copper/events";

const mocks = getAppShellMocks();
beforeEach(resetAppShellMocks);

it("creates a folder through an app dialog without window.prompt", async () => {
  const prompt = vi.spyOn(window, "prompt");
  const user = userEvent.setup();
  renderShell();
  await user.click(await screen.findByRole("button", { name: "Add to Vault" }));
  await user.click(screen.getByRole("menuitem", { name: "New folder" }));
  expect(
    await screen.findByRole("dialog", { name: "New folder" }),
  ).toBeVisible();
  expect(screen.getByRole("textbox", { name: "Folder name" })).toHaveFocus();
  await user.type(
    screen.getByRole("textbox", { name: "Folder name" }),
    "research",
  );
  await user.click(screen.getByRole("button", { name: "Create folder" }));
  await waitFor(() =>
    expect(mocks.createFolder).toHaveBeenCalledWith("demo", "research"),
  );
  expect(prompt).not.toHaveBeenCalled();
});

it("returns keyboard focus to the folder button after canceling", async () => {
  const user = userEvent.setup();
  renderShell();
  const trigger = await screen.findByRole("button", { name: "Add to Vault" });
  await user.click(trigger);
  await user.click(screen.getByRole("menuitem", { name: "New folder" }));
  await screen.findByRole("textbox", { name: "Folder name" });
  await user.keyboard("{Escape}");
  await waitFor(() => expect(trigger).toHaveFocus());
});

it("renames from the displayed title and preserves the file extension", async () => {
  const user = userEvent.setup();
  const follow = vi.spyOn(recording, "moveRecording");
  localStorage.setItem("copper:folds", '[["demo:Inbox/copper.md",["## A"]]]');
  chooseDelimiter("demo", "Inbox/copper.md", ";");
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  await user.click(
    within(screen.getByRole("heading", { name: "copper" })).getByRole("button"),
  );
  const title = await screen.findByRole("textbox", { name: "Note title" });
  await user.clear(title);
  await user.type(title, "My research{Enter}");
  await waitFor(() =>
    expect(mocks.renameFile).toHaveBeenCalledWith(
      "demo",
      "Inbox/copper.md",
      "Inbox/My research.md",
      { review: "current" },
    ),
  );
  expect(
    await screen.findByRole("heading", { name: "My research" }),
  ).toBeVisible();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Rename note" })).toHaveFocus(),
  );
  // A recording that runs for this note goes on in it.
  expect(follow).toHaveBeenCalledWith(
    "demo",
    "Inbox/copper.md",
    "Inbox/My research.md",
  );
  follow.mockRestore();
  // Data that is kept under the path of the file follows too.
  expect(localStorage.getItem("copper:folds")).toBe(
    '[["demo:Inbox/My research.md",["## A"]]]',
  );
  expect(delimiterOf("demo", "Inbox/My research.md", "")).toBe(";");
  expect(delimiterOf("demo", "Inbox/copper.md", "")).toBe(",");
});

it("creates an empty note body without inserting another title heading", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.click(await screen.findByRole("button", { name: "New note" }));
  await waitFor(() =>
    expect(mocks.createFile).toHaveBeenCalledWith("demo", "Untitled.md", ""),
  );
});

it("offers actions for the right-clicked note without changing the active note", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  await user.pointer({
    keys: "[MouseRight]",
    target: await screen.findByText("Architecture"),
  });
  expect(await screen.findByRole("menuitem", { name: "Rename" })).toBeVisible();
  await user.click(screen.getByRole("menuitem", { name: "Rename" }));
  const name = await screen.findByRole("textbox", { name: "File name" });
  await user.clear(name);
  await user.type(name, "System design{Enter}");
  await waitFor(() =>
    expect(mocks.renameFile).toHaveBeenCalledWith(
      "demo",
      "Projects/architecture.md",
      "Projects/System design.md",
      { review: "current" },
    ),
  );
  expect(screen.getByRole("heading", { name: "copper" })).toBeVisible();
});

it("creates nested folders through the same file-tree dialog", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.pointer({
    keys: "[MouseRight]",
    target: await screen.findByRole("treeitem", { name: "Projects" }),
  });
  await user.click(screen.getByRole("menuitem", { name: "New folder" }));
  await user.type(
    await screen.findByRole("textbox", { name: "Folder name" }),
    "research{Enter}",
  );
  await waitFor(() =>
    expect(mocks.createFolder).toHaveBeenCalledWith(
      "demo",
      "Projects/research",
    ),
  );
});

it.each([false, true])(
  "keeps a failed title rename and unsaved body for retry (autosave first: %s)",
  async (autosaveFirst) => {
    const saveFile = mocks.saveFile.getMockImplementation();
    if (!saveFile) throw new Error("Missing save fixture");
    mocks.saveFile.mockRejectedValue(new Error("Disk is full"));
    try {
      const user = userEvent.setup();
      renderShell({ realEditor: true });
      await user.click(await screen.findByText("Copper MVP"));
      const editor = await screen.findByRole("textbox", {
        name: "Markdown editor",
      });
      const view = EditorView.findFromDOM(editor);
      act(() =>
        view?.dispatch({
          changes: {
            from: 0,
            to: view.state.doc.length,
            insert: "My unsaved body",
          },
        }),
      );
      if (autosaveFirst) {
        await act(async () => {
          await expect(flushOpenDocuments("demo")).rejects.toThrow(
            "Disk is full",
          );
        });
      }
      await user.click(screen.getByRole("button", { name: "Rename note" }));
      const title = screen.getByRole("textbox", { name: "Note title" });
      await user.clear(title);
      await user.type(title, "Research.v1{Enter}");
      expect(
        await screen.findByText("Disk is full", {
          selector: ".copper-title-error",
        }),
      ).toHaveAttribute("role", "alert");
      expect(title).toHaveValue("Research.v1");
      expect(editor).toHaveTextContent("My unsaved body");
      expect(mocks.renameFile).not.toHaveBeenCalled();
      mocks.saveFile.mockImplementation(saveFile);
      await user.type(title, "{Enter}");
      await waitFor(() =>
        expect(mocks.renameFile).toHaveBeenCalledWith(
          "demo",
          "Inbox/copper.md",
          "Inbox/Research.v1.md",
          { review: "current" },
        ),
      );
      expect(mocks.saveFile).toHaveBeenCalledWith(
        "demo",
        "Inbox/copper.md",
        "My unsaved body",
        "revision",
      );
    } finally {
      mocks.saveFile.mockImplementation(saveFile);
    }
  },
);

it("cancels a title edit without renaming the file", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  await user.click(screen.getByRole("button", { name: "Rename note" }));
  const title = screen.getByRole("textbox", { name: "Note title" });
  await user.clear(title);
  await user.type(title, "Changed{Escape}");
  expect(screen.getByRole("heading", { name: "copper" })).toBeVisible();
  expect(mocks.renameFile).not.toHaveBeenCalled();
});

it("keeps the rename dialog open when a destination already exists", async () => {
  mocks.renameFile.mockRejectedValueOnce(
    new Error("Destination already exists"),
  );
  const user = userEvent.setup();
  renderShell();
  await user.pointer({
    keys: "[MouseRight]",
    target: await screen.findByText("Architecture"),
  });
  await user.click(screen.getByRole("menuitem", { name: "Rename" }));
  const field = screen.getByRole("textbox", { name: "File name" });
  await user.clear(field);
  await user.type(field, "Existing{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Destination already exists",
  );
  expect(field).toHaveValue("Existing");
});

it("archives the context-menu target and keeps another note active", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  await user.pointer({
    keys: "[MouseRight]",
    target: await screen.findByText("Architecture"),
  });
  await user.click(screen.getByRole("menuitem", { name: "Archive" }));
  await waitFor(() =>
    expect(mocks.archiveFile).toHaveBeenCalledWith(
      "demo",
      "Projects/architecture.md",
    ),
  );
  expect(screen.getByRole("heading", { name: "copper" })).toBeVisible();
});

it("keeps the tab of an archived note that a PDF brought back", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  await user.click(screen.getByRole("button", { name: "More file actions" }));
  await user.click(screen.getByRole("menuitem", { name: "Archive" }));
  await user.click(
    await screen.findByRole("button", { name: "More file actions" }),
  );
  await screen.findByRole("menuitem", { name: "Restore from Archive" });
  await user.keyboard("{Escape}");
  act(() => {
    window.dispatchEvent(
      new CustomEvent<NoteMoved>(NOTE_MOVED_EVENT, {
        cancelable: true,
        detail: {
          vaultId: "demo",
          from: "Archive/Inbox/copper.md",
          to: "Inbox/copper-2.md",
        },
      }),
    );
  });
  expect(await screen.findByRole("tab")).toHaveTextContent("copper-2.md");
});

it("follows a note that a note window moved, without its comments", async () => {
  const user = userEvent.setup();
  const heard = new Map<string, (payload: unknown) => void>();
  vi.stubGlobal("copperDesktop", {
    invoke: () => Promise.reject(new Error("Not here")),
    on: (channel: string, handler: (payload: unknown) => void) => {
      heard.set(channel, handler);
      return () => heard.delete(channel);
    },
  });
  try {
    renderShell();
    await user.dblClick(await screen.findByText("Copper MVP"));
    expect(await screen.findByRole("tab")).toHaveTextContent("copper.md");
    localStorage.setItem(passageKey("demo", "Inbox/copper.md"), "[]");
    const move = (vaultId: string) =>
      act(() =>
        heard.get("note:moved")?.({
          vaultId,
          from: "Inbox/copper.md",
          to: "Archive/Inbox/copper-old.md",
        }),
      );
    move("another");
    expect(screen.getByRole("tab")).toHaveTextContent("copper.md");
    move("demo");
    expect(await screen.findByRole("tab")).toHaveTextContent("copper-old.md");
    // The note window moves them itself.
    expect(localStorage.getItem(passageKey("demo", "Inbox/copper.md"))).toBe(
      "[]",
    );
  } finally {
    vi.unstubAllGlobals();
  }
});

it("provides the shared actions on pinned notes", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  await user.click(screen.getByRole("button", { name: "Favorite note" }));
  await user.pointer({
    keys: "[MouseRight]",
    target: within(screen.getByLabelText("Vault navigation")).getByText(
      "copper.md",
    ),
  });
  expect(await screen.findByRole("menuitem", { name: "Rename" })).toBeVisible();
  expect(
    screen.getByRole("menuitem", { name: "Move to Trash…" }),
  ).toBeVisible();
});

it("keeps folder errors in the dialog without losing its name", async () => {
  mocks.createFolder.mockRejectedValueOnce(new Error("Permission denied"));
  const user = userEvent.setup();
  renderShell();
  await user.click(await screen.findByRole("button", { name: "Add to Vault" }));
  await user.click(screen.getByRole("menuitem", { name: "New folder" }));
  const field = screen.getByRole("textbox", { name: "Folder name" });
  await user.type(field, "research{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Permission denied",
  );
  expect(field).toHaveValue("research");
});
