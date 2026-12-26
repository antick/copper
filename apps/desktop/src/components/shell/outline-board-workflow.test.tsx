import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";
import { runCommand } from "@/app/commands/registry";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
} from "@/components/shell/app-shell-test-harness";

const mocks = getAppShellMocks();
beforeEach(() => {
  resetAppShellMocks();
  mocks.createFile.mockClear();
});

async function makeBoard(note: string) {
  mocks.noteText = note;
  renderShell();
  await userEvent.click(await screen.findByText("Copper MVP"));
  act(() => runCommand("board-from-outline"));
}

it("makes a board beside the note from its list", async () => {
  await makeBoard("- Plan\n  - Dig\n");
  await waitFor(() => expect(mocks.createFile).toHaveBeenCalledTimes(1));
  const [vault, path, contents] = mocks.createFile.mock
    .calls[0] as unknown as string[];
  expect([vault, path]).toEqual(["demo", "Inbox/copper board.canvas"]);
  const board = JSON.parse(contents);
  expect(board.nodes.map(({ text }: { text: string }) => text)).toEqual([
    "Plan",
    "Dig",
  ]);
  expect(board.edges).toHaveLength(1);
});

it("says when the note has no list and makes no file", async () => {
  await makeBoard("# Only text\n");
  expect(await screen.findByText(/This note has no list/)).toBeVisible();
  expect(mocks.createFile).not.toHaveBeenCalled();
});
