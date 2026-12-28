import { EditorView } from "@codemirror/view";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runCommand } from "@/app/commands/registry";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
} from "@/components/shell/app-shell-test-harness";
import { MediaPlayer } from "@/features/media/media-player";
import { playFrom } from "@/features/media/media-time";
import { moveDay } from "../../../shared/calendar";
import { localDay } from "../../../shared/local-day";

const mocks = getAppShellMocks();
beforeEach(resetAppShellMocks);
const { scrollIntoView } = HTMLElement.prototype;
afterEach(() => {
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
});

it("shows To review once a note is in review, and counts what is due", async () => {
  const user = userEvent.setup();
  renderShell();
  const sidebar = await screen.findByRole("complementary", {
    name: "Vault navigation",
  });
  const entry = () =>
    within(sidebar).queryByRole("button", { name: /To review/ });
  await user.click(await screen.findByText("Copper MVP"));
  expect(entry()).toBeNull();
  await user.click(screen.getByRole("button", { name: "More file actions" }));
  await user.click(screen.getByRole("menuitem", { name: "Add to review" }));
  await waitFor(() => expect(entry()).toHaveTextContent("To review0"));
  expect(mocks.review.notes).toEqual([
    { path: "Inbox/copper.md", due: moveDay(localDay(), 1), days: 0 },
  ]);

  // The command takes the same note out, and the entry goes with the last one.
  await act(async () => runCommand("toggle-review"));
  await waitFor(() => expect(entry()).toBeNull());
  expect(mocks.review.notes).toEqual([]);
});

it("takes notes out of To review when the tree moves them to Trash", async () => {
  const user = userEvent.setup();
  mocks.navigationLayout = "tree";
  mocks.review = {
    version: 1,
    notes: ["root-note.md", "Projects/a.md"].map((path) => ({
      path,
      due: "2020-01-01",
      days: 3,
    })),
  };
  renderShell();
  const sidebar = await screen.findByLabelText("Vault navigation");
  const entry = () =>
    within(sidebar).queryByRole("button", { name: /To review/ });
  await waitFor(() => expect(entry()).toHaveTextContent("To review2"));
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  const trash = async (name: RegExp, left: typeof mocks.review.notes) => {
    mocks.trashFile.mockImplementationOnce(async () => {
      mocks.review = { version: 1, notes: left };
      return undefined;
    });
    await user.pointer({
      keys: "[MouseRight]",
      target: await screen.findByRole("treeitem", { name }),
    });
    await user.click(await screen.findByRole("menuitem", { name: /Trash/ }));
  };
  // A folder and a file.
  await trash(/^Projects/, mocks.review.notes.slice(0, 1));
  await waitFor(() => expect(entry()).toHaveTextContent("To review1"));
  await trash(/^root-note/, []);
  await waitFor(() => expect(entry()).toBeNull());
  confirm.mockRestore();
});

it("opens the review and the week of daily notes with commands", async () => {
  mocks.review = {
    version: 1,
    notes: [{ path: "Inbox/copper.md", due: "2020-01-01", days: 3 }],
  };
  renderShell();
  await screen.findByText("Copper MVP");
  act(() => runCommand("open-review"));
  expect(
    await screen.findByRole("heading", { name: "Copper MVP" }),
  ).toBeVisible();
  act(() => runCommand("daily-week"));
  expect(
    await screen.findByRole("button", { name: "Next week" }),
  ).toBeVisible();
  expect(mocks.createFile).not.toHaveBeenCalled();
});

it("keeps the sections of Today in the session of the Vault", async () => {
  const user = userEvent.setup();
  mocks.loadSession.mockResolvedValueOnce({
    tabs: [],
    activePath: null,
    favorites: [],
    todaySections: { order: ["recent", "later"], hidden: ["due"] },
  });
  renderShell();
  await waitFor(() => expect(mocks.saveSession).toHaveBeenCalled());
  await user.click(screen.getByRole("button", { name: "Calendar" }));
  expect(
    (await screen.findAllByRole("heading", { level: 2 })).map(
      (item) => item.textContent,
    ),
  ).toEqual(["Today", "Schedule", "Habits", "Next 7 days", "Recent notes"]);
  await user.click(screen.getByRole("button", { name: "Customize" }));
  await user.click(screen.getByRole("checkbox", { name: "Habits" }));
  await waitFor(() =>
    expect(mocks.saveSession).toHaveBeenLastCalledWith(
      "demo",
      expect.objectContaining({
        todaySections: {
          order: ["recent", "later"],
          hidden: ["due", "habits"],
        },
      }),
    ),
  );
});

it("changes the review only for the note on screen", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  await screen.findByRole("button", { name: "More file actions" });
  // The week hides the note of the tab.
  act(() => runCommand("daily-week"));
  await screen.findByRole("button", { name: "Next week" });
  await act(async () => runCommand("toggle-review"));
  expect(mocks.review.notes).toEqual([]);
});

it("does not change the review of a note behind Settings", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  await screen.findByRole("button", { name: "More file actions" });
  act(() => runCommand("settings"));
  await screen.findByRole("heading", { name: "Settings" });
  await act(async () => runCommand("toggle-review"));
  expect(mocks.review.notes).toEqual([]);
});

it("shows the tabs again when a recording under a page starts to play", async () => {
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  const scrolled: boolean[] = [];
  HTMLElement.prototype.scrollIntoView = function () {
    if (this instanceof HTMLMediaElement)
      scrolled.push(!this.closest("[hidden]"));
  };
  renderShell();
  await screen.findByText("Copper MVP");
  act(() => runCommand("daily-week"));
  const next = await screen.findByRole("button", { name: "Next week" });
  const tabs = document.querySelector<HTMLElement>(".copper-editor-group");
  expect(tabs).not.toBeVisible();
  // The player of the active tab, and one on the page that covers it.
  const { unmount } = render(<MediaPlayer vaultId="demo" path="Talk.webm" />, {
    container: tabs?.appendChild(document.createElement("div")),
  });
  const other = render(<MediaPlayer vaultId="demo" path="Talk.webm" />);
  act(() => void playFrom("demo", "Talk.webm", 5));
  expect(play.mock.contexts).toEqual([
    other.container.querySelector("audio, video"),
  ]);
  expect(next).toBeVisible();
  other.unmount();
  act(() => void playFrom("demo", "Talk.webm", 9));
  expect(play).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(tabs).toBeVisible());
  // It can only scroll to a player that is drawn.
  await waitFor(() => expect(scrolled).toEqual([true, true]));
  expect(screen.queryByRole("button", { name: "Next week" })).toBeNull();
  unmount();
  vi.restoreAllMocks();
});

it("offers the review and lock commands only for the note on screen", async () => {
  const user = userEvent.setup();
  renderShell();
  await user.click(await screen.findByText("Copper MVP"));
  const sidebar = screen.getByRole("complementary", {
    name: "Vault navigation",
  });
  const go = (name: RegExp) =>
    user.click(within(sidebar).getByRole("button", { name }));
  const options = async (words: string) => {
    act(() => runCommand("command-palette"));
    await user.type(await screen.findByRole("combobox"), words);
    const found = screen
      .queryAllByRole("option")
      .map((option) => option.textContent);
    await user.keyboard("{Escape}");
    return found.join();
  };
  await go(/To-dos/);
  expect(await options("lock file")).not.toContain("Lock file");
  // Also with a shortcut of the user.
  await act(async () => runCommand("lock-file"));
  await act(async () => runCommand("toggle-review"));
  expect(mocks.locks).toEqual([]);
  expect(mocks.review.notes).toEqual([]);
  // The note shows again, although no other one was opened.
  await go(/All Notes/);
  expect(await options("lock file")).toContain("Lock file");
  await act(async () => runCommand("toggle-review"));
  await waitFor(() => expect(mocks.review.notes).toHaveLength(1));
  await act(async () => runCommand("lock-file"));
  await waitFor(() => expect(mocks.locks).toHaveLength(1));
});

it("changes only the day on screen, not the note under the week", async () => {
  const user = userEvent.setup();
  mocks.loadSession.mockResolvedValue({
    tabs: [{ path: "root-note.md", preview: false }],
    activePath: "root-note.md",
    leftCollapsed: false,
    rightCollapsed: true,
    favorites: [],
  });
  mocks.readFile = (path) => {
    if (path === "root-note.md") return "Under one.\n\nUnder two.\n";
    if (path.includes(localDay())) return "Day one.\n\nDay two.\n";
    throw Object.assign(new Error("gone"), { code: "not_found" });
  };
  renderShell({ realEditor: true });
  const editor = (area: string) =>
    waitFor(() => {
      const found = document.querySelector<HTMLElement>(`${area} .cm-editor`);
      const view = found && EditorView.findFromDOM(found);
      if (!view) throw new Error(`no editor in ${area}`);
      return view;
    });
  const under = await editor(".copper-editor-group");
  await waitFor(() => expect(under.state.doc.toString()).toContain("Under"));
  act(() => runCommand("daily-week"));
  const day = await editor(".copper-week");
  await waitFor(() => expect(day.state.doc.toString()).toContain("Day one"));
  act(() => day.focus());

  await user.keyboard("{Control>}{Alt>}x{/Alt}{/Control}");
  await waitFor(() =>
    expect(day.state.doc.toString()).not.toContain("Day one"),
  );
  act(() => runCommand("search-in-file"));
  await waitFor(() => expect(day.dom.querySelector(".cm-search")).toBeTruthy());
  expect(under.dom.querySelector(".cm-search")).toBeNull();
  expect(under.state.doc.toString()).toBe("Under one.\n\nUnder two.\n");
});

it("shows the page of a command over an issue that is open", async () => {
  const user = userEvent.setup();
  renderShell();
  await screen.findByText("Copper MVP");
  act(() => runCommand("toggle-tasks"));
  await user.click(await screen.findByText("Fast board"));
  await screen.findByLabelText("Issue title");
  act(() => runCommand("open-waiting"));
  await waitFor(() =>
    expect(screen.queryByLabelText("Issue title")).toBeNull(),
  );
});
