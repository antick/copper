import { EditorView } from "@codemirror/view";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
} from "@/components/shell/app-shell-test-harness";

const mocks = getAppShellMocks();
beforeEach(resetAppShellMocks);

async function openEditedNote(text: string) {
  await userEvent.setup().click(await screen.findByText("Copper MVP"));
  const host = await screen.findByTestId("copper-editor");
  const editor = host.querySelector(".cm-editor");
  const view = editor ? EditorView.findFromDOM(editor as HTMLElement) : null;
  if (!view) throw new Error("CodeMirror view was not mounted");
  view.dispatch({ changes: { from: view.state.doc.length, insert: text } });
}

it("exports the note with unsaved edits from the file actions menu", async () => {
  const user = userEvent.setup();
  renderShell({ realEditor: true });
  await openEditedNote("\n\nExported paragraph");

  await user.click(screen.getByRole("button", { name: "More file actions" }));
  await user.click(screen.getByRole("menuitem", { name: "Export as PDF…" }));

  await waitFor(() => expect(mocks.exportNote).toHaveBeenCalledTimes(1));
  const [format, name, html] = mocks.exportNote.mock.calls[0] as unknown as [
    string,
    string,
    string,
  ];
  expect(format).toBe("pdf");
  expect(name).toBe("copper");
  // The pending edit is saved first; the export then reads the saved file.
  expect(mocks.saveFile).toHaveBeenCalledWith(
    "demo",
    "Inbox/copper.md",
    expect.stringContaining("Exported paragraph"),
    "revision",
  );
  expect(html).toMatch(/<h1[^>]*>Note<\/h1>/);
  expect(html).not.toMatch(/<script/i);
  expect(mocks.saveFile.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.exportNote.mock.invocationCallOrder[0],
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    "PDF export saved.",
  );
});

it("reports canceled and failed exports", async () => {
  const user = userEvent.setup();
  renderShell({ realEditor: true });
  await openEditedNote("");
  mocks.exportNote.mockResolvedValueOnce("canceled");
  await user.click(screen.getByRole("button", { name: "More file actions" }));
  await user.click(screen.getByRole("menuitem", { name: "Export as HTML…" }));
  expect(await screen.findByText("Export canceled.")).toBeInTheDocument();

  mocks.exportNote.mockRejectedValueOnce(new Error("Disk full"));
  await user.click(screen.getByRole("button", { name: "More file actions" }));
  await user.click(screen.getByRole("menuitem", { name: "Export as HTML…" }));
  const failure = await screen.findByText(
    "Couldn’t export the note: Disk full",
  );
  expect(failure.closest(".copper-export-message")).toHaveAttribute(
    "role",
    "alert",
  );
});

it("offers export commands only for Markdown notes", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.keyboard("{Meta>}k{/Meta}");
  expect(
    screen.queryByRole("option", { name: /Export note as PDF/ }),
  ).not.toBeInTheDocument();
});

it("selects notes from a folder menu and exports a single document", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.pointer({
    keys: "[MouseRight]",
    target: await screen.findByRole("treeitem", { name: "Projects" }),
  });
  await user.click(
    await screen.findByRole("menuitem", { name: "Export notes…" }),
  );
  const note = await screen.findByRole("checkbox", { name: "architecture" });
  await user.click(note);
  await user.click(screen.getByRole("radio", { name: "HTML" }));
  expect(screen.getByRole("button", { name: "Export HTML" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Select all" }));
  await user.click(screen.getByRole("radio", { name: "PDF" }));
  await user.click(screen.getByRole("button", { name: "Export PDF" }));
  await waitFor(() =>
    expect(mocks.exportNote).toHaveBeenCalledWith(
      "pdf",
      "Projects",
      expect.stringContaining('href="#note-1"'),
    ),
  );
});

it.each([
  ["Export notes…", "treeitem"],
  ["Move to…", "treeitem"],
  ["Word, ePub and styles…", "button"],
])(
  "gives the focus back after the dialog of “%s” closes",
  async (item, role) => {
    const user = userEvent.setup();
    renderShell({ realEditor: true });
    const inTree = role === "treeitem";
    if (!inTree) await openEditedNote("");
    const from = await screen.findByRole(role, {
      name: inTree ? "Projects" : "More file actions",
    });
    if (inTree) await user.pointer({ keys: "[MouseRight]", target: from });
    else await user.click(from);
    await user.click(await screen.findByRole("menuitem", { name: item }));
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(from).toHaveFocus());
  },
);
