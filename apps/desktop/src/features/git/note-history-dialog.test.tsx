import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NoticeBar } from "@/components/shell/notice";
import {
  NoteHistoryDialog,
  showNoteHistory,
} from "@/features/git/note-history-dialog";
import { diffRows } from "@/features/git/version-diff";

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  history: vi.fn(),
  version: vi.fn(),
  enable: vi.fn(async () => true),
  read: vi.fn(),
  save: vi.fn(),
  versions: vi.fn(),
  versionText: vi.fn(),
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    git: {
      status: mocks.status,
      history: mocks.history,
      version: mocks.version,
      enable: mocks.enable,
    },
    files: {
      read: mocks.read,
      save: mocks.save,
      versions: mocks.versions,
      versionText: mocks.versionText,
    },
    search: { indexFile: async () => undefined },
  },
}));

const rev = (hash: string) => ({ path: "a.md", hash, size: 1, mtimeNs: 1 });
beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.versions.mockResolvedValue([]);
  mocks.status.mockResolvedValue({ kind: "git" });
  mocks.history.mockResolvedValue([
    {
      commit: "b".repeat(40),
      date: "2026-12-24T10:00:00Z",
      subject: "Second",
      path: "a.md",
      added: 1,
      removed: 1,
    },
    {
      commit: "a".repeat(40),
      date: "2026-12-20T10:00:00Z",
      subject: "First",
      path: "old.md",
      added: 1,
      removed: 0,
    },
  ]);
  mocks.version.mockImplementation(async (_vault, { subject }) => ({
    text: `${subject} text`,
    diff: "@@ -1 +1 @@\n-before\n+after\n",
  }));
});

async function open() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoteHistoryDialog vaultId="v" />
      <NoticeBar />
    </QueryClientProvider>,
  );
  act(() => showNoteHistory("a.md"));
  return screen.findByRole("dialog", { name: "Version history" });
}

describe("version history", () => {
  it("shows the newest change first and another version when picked", async () => {
    const user = userEvent.setup();
    const dialog = await open();
    expect(await within(dialog).findByText("after")).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: /First/ }));
    await user.click(
      within(dialog).getByRole("button", { name: "This version" }),
    );
    expect(await within(dialog).findByText("First text")).toBeVisible();
  });

  it("restores a version that Copper kept, without Git", async () => {
    const user = userEvent.setup();
    mocks.status.mockResolvedValue({ kind: "not_git" });
    mocks.versions.mockResolvedValue([
      { id: 3, saved: 1_798_000_000_000, size: 9, reason: "edit" },
    ]);
    mocks.versionText.mockResolvedValue("# A\nold line");
    mocks.read.mockResolvedValue(["# A\nnew line", rev("now")]);
    mocks.save.mockResolvedValue(rev("restored"));
    const dialog = await open();
    const removed = await within(dialog).findByText("old line");
    expect(removed.closest("del")).not.toBeNull();
    expect(within(dialog).getByText("new line").closest("ins")).not.toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Restore" }));
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith(
        "v",
        "a.md",
        "# A\nold line",
        "now",
      ),
    );
    expect(mocks.history).not.toHaveBeenCalled();
  });

  it("restores with the revision on disk and can undo it", async () => {
    const user = userEvent.setup();
    mocks.read.mockResolvedValue(["now", rev("now")]);
    mocks.save.mockResolvedValueOnce(rev("restored"));
    mocks.save.mockResolvedValueOnce(rev("undone"));
    const dialog = await open();
    await within(dialog).findByText("after");
    await user.click(within(dialog).getByRole("button", { name: "Restore" }));
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith(
        "v",
        "a.md",
        "Second text",
        "now",
      ),
    );
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(mocks.save).toHaveBeenLastCalledWith(
        "v",
        "a.md",
        "now",
        "restored",
      ),
    );
  });

  it("keeps the dialog open and says why a restore failed", async () => {
    const user = userEvent.setup();
    mocks.read.mockResolvedValue(["now", rev("now")]);
    mocks.save.mockRejectedValue(new Error("The file changed on disk"));
    const dialog = await open();
    await within(dialog).findByText("after");
    await user.click(within(dialog).getByRole("button", { name: "Restore" }));
    expect(await screen.findByText(/The file changed on disk/)).toBeVisible();
    expect(dialog).toBeInTheDocument();
  });

  it("does not offer a version without text", async () => {
    mocks.version.mockResolvedValue({ text: null, unreadable: true, diff: "" });
    const dialog = await open();
    await within(dialog).findByText("Only the name of the note changed.");
    expect(
      within(dialog).getByRole("button", { name: "Restore" }),
    ).toBeDisabled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "This version" }),
    );
    expect(within(dialog).getByText(/not UTF-8 text/)).toBeVisible();
  });

  it("asks for Git before it reads anything", async () => {
    mocks.status.mockResolvedValue({ kind: "untrusted" });
    const dialog = await open();
    expect(
      await within(dialog).findByRole("button", { name: "Enable Git…" }),
    ).toBeVisible();
    expect(mocks.history).not.toHaveBeenCalled();
  });

  it("explains a Vault without Git", async () => {
    mocks.status.mockResolvedValue({ kind: "not_git" });
    const dialog = await open();
    expect(
      await within(dialog).findByText(/No versions yet\. Copper keeps one/),
    ).toBeVisible();
  });
});

describe("diff rows", () => {
  it("skips headers, counts gaps and keeps lines that look like headers", () => {
    expect(
      diffRows(
        "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -3,2 +3,2 @@ title\n same\n--- old\n+++ new\n@@ -10 +10 @@\n-a\n+b\n\\ No newline at end of file\n",
      ),
    ).toEqual([
      { kind: "gap", lines: 2 },
      { kind: "same", text: "same" },
      { kind: "del", text: "-- old" },
      { kind: "add", text: "++ new" },
      { kind: "gap", lines: 5 },
      { kind: "del", text: "a" },
      { kind: "add", text: "b" },
    ]);
  });
});
