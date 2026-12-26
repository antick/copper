import { EditorView } from "@codemirror/view";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
} from "./app-shell-test-harness";

it("returns to the previous position after a search within the active note", async () => {
  resetAppShellMocks();
  const user = userEvent.setup();
  getAppShellMocks().noteText = "At the start\n\nNear the footbridge";
  getAppShellMocks().searchHits = [
    {
      path: "Inbox/copper.md",
      title: "Trail guide",
      snippet: "Near the footbridge",
      tags: [],
      mtimeNs: 1,
    },
  ];
  renderShell({ realEditor: true });
  await user.click(await screen.findByText("Copper MVP"));
  const host = await screen.findByTestId("copper-editor");
  const editor = host.querySelector<HTMLElement>(".cm-editor");
  const view = editor && EditorView.findFromDOM(editor);
  if (!view) throw Error("Missing editor");
  view.scrollDOM.scrollTop = 236;
  await user.click(screen.getByRole("button", { name: "Search Vault" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "Search Vault" }),
  );
  await user.type(dialog.getByRole("textbox"), "footbridge");
  await dialog.findByText("Trail guide");
  await user.keyboard("{Enter}");
  expect(
    view.state.sliceDoc(
      view.state.selection.main.from,
      view.state.selection.main.to,
    ),
  ).toBe("footbridge");
  view.scrollDOM.scrollTop = 800;
  const back = screen.getByRole("button", { name: "Back" });
  expect(back).toBeEnabled();
  await user.click(back);
  await waitFor(() => expect(view.scrollDOM.scrollTop).toBe(236));
  await user.click(screen.getByRole("button", { name: "Forward" }));
  await waitFor(() => expect(view.scrollDOM.scrollTop).toBe(800));
});

it("counts formatted headings and hyphenated references at the resolved outline entry", async () => {
  resetAppShellMocks();
  const mocks = getAppShellMocks();
  mocks.noteText = "## Next *Steps*\nTry this";
  mocks.backlinks = [
    {
      sourcePath: "Guide.md",
      targetRaw: "Copper",
      targetHeading: "next-steps",
    },
  ];
  renderShell({ realEditor: true });
  await userEvent.setup().click(await screen.findByText("Copper MVP"));
  expect(
    await screen.findByLabelText("1 reference to Next *Steps*"),
  ).toHaveTextContent("1");
});
