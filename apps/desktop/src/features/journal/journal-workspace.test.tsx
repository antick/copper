import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ComponentProps, useReducer } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { JournalMarkdown } from "@/features/journal/journal-markdown";
import {
  initialJournalNavigation,
  journalNavigationReducer,
} from "@/features/journal/journal-navigation";
import { JournalWorkspace } from "@/features/journal/journal-workspace";
import { useJournalMutations } from "@/features/journal/queries";
import { copper } from "@/lib/copper";
import {
  journalChecklistCounts,
  journalEntryPath,
  toggleJournalChecklistLine,
} from "../../../shared/journal";

const mocks = vi.hoisted(() => ({
  files: new Map<string, string>(),
  read: vi.fn(async () => ["Plan", { hash: "revision" }]),
  indexFile: vi.fn(async () => undefined),
  notePathByTitle: vi.fn(async () => "meeting.md"),
  indexPending: false,
  listCalls: { count: 0 },
  problems: [] as Array<{ path: string; reason: string }>,
  createIssue: vi.fn(async (_vaultId: string, input: { title: string }) => ({
    id: "ISSUE-7",
    title: input.title,
  })),
}));

vi.mock(
  "@/features/journal/journal-editor",
  () => import("@/features/journal/journal-editor-test-double"),
);
vi.mock("@/lib/copper", async () => {
  const service = await import("@/preview/preview-journal-service");
  const call =
    (command: string) =>
    async (_vaultId: string, id?: unknown, input?: Record<string, unknown>) => {
      const result = service.dispatchPreviewJournal(
        command,
        typeof id === "string"
          ? { path: id, ...(input ?? {}) }
          : { ...((id as object) ?? {}) },
        mocks.files,
      );
      if (mocks.indexPending && command !== "list_journal_entries")
        return { ...(result as object), indexPending: true };
      return result;
    };
  return {
    copper: {
      files: { read: mocks.read },
      journal: {
        listEntries: (...args: Parameters<ReturnType<typeof call>>) => {
          mocks.listCalls.count += 1;
          return call("list_journal_entries")(...args);
        },
        createEntry: (_vaultId: string, body: string) =>
          Promise.resolve().then(() => ({
            ...(service.dispatchPreviewJournal(
              "create_journal_entry",
              { body },
              mocks.files,
            ) as object),
            indexPending: mocks.indexPending,
          })),
        listProblems: async () => mocks.problems,
        updateEntry: call("update_journal_entry"),
        archiveEntry: call("archive_journal_entry"),
        restoreEntry: call("restore_journal_entry"),
        deleteEntry: call("delete_journal_entry"),
      },
      search: {
        indexFile: mocks.indexFile,
        notePathByTitle: mocks.notePathByTitle,
      },
      tasks: { createIssue: mocks.createIssue },
    },
  };
});

function seed(id: string, body: string, extra = "") {
  const created = new Date().toISOString();
  mocks.files.set(
    journalEntryPath(id, false),
    `---\ntype: journal\nid: ${id}\ncreated: ${created}\nupdated: ${created}\n${extra}---\n${body}`,
  );
}

function Harness(props: Partial<ComponentProps<typeof JournalWorkspace>> = {}) {
  const [navigation, dispatch] = useReducer(
    journalNavigationReducer,
    initialJournalNavigation,
  );
  return (
    <JournalWorkspace
      vaultId="demo"
      vaultName="Demo"
      platform="macos"
      leftCollapsed={false}
      onToggleLeft={() => undefined}
      navigation={navigation}
      onNavigate={dispatch}
      onOpenNote={() => false}
      onOpenNotePath={() => undefined}
      onCreateNote={async () => "note.md"}
      onOpenIssue={() => undefined}
      {...props}
    />
  );
}

function renderJournal(
  props: Partial<ComponentProps<typeof JournalWorkspace>> = {},
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
) {
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <Harness {...props} />
        </TooltipProvider>
      </QueryClientProvider>,
    ),
  };
}

describe("JournalWorkspace", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.files.clear();
    mocks.indexPending = false;
    mocks.read.mockReset();
    mocks.indexFile.mockClear();
    mocks.createIssue.mockClear();
    mocks.listCalls.count = 0;
    mocks.problems = [];
  });

  it("orders UTC offsets by instant in preview and after a cache update", async () => {
    for (const [suffix, created] of [
      ["aaaa", "2026-12-20T10:00:00+05:30"],
      ["bbbb", "2026-12-20T06:00:00Z"],
      ["cccc", "2026-12-20T01:00:00-05:00"],
    ]) {
      const id = `20261220-090000-${suffix}`;
      mocks.files.set(
        journalEntryPath(id, false),
        `---\ntype: journal\nid: ${id}\ncreated: ${created}\n---\n${suffix}\n`,
      );
    }
    renderJournal();
    const order = () =>
      screen
        .getAllByRole("article")
        .map((card) => card.getAttribute("data-entry-path")?.slice(-7, -3));
    await screen.findByText("aaaa");
    expect(order()).toEqual(["cccc", "bbbb", "aaaa"]);
    fireEvent.click(screen.getAllByRole("button", { name: "Edit entry" })[0]);
    const box = screen.getByRole("textbox", { name: "Edit journal entry" });
    fireEvent.change(box, { target: { value: "Edited" } });
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    await screen.findByText("Edited");
    expect(order()).toEqual(["cccc", "bbbb", "aaaa"]);
  });

  it("leaves single-key shortcuts to an open menu or dialog", async () => {
    const user = userEvent.setup();
    seed("20261220-090000-aaaa", "Menu entry\n");
    renderJournal();
    await user.click(
      await screen.findByRole("button", { name: "More entry actions" }),
    );
    const menu = await screen.findByRole("menu");
    await user.keyboard("c");
    expect(screen.queryByRole("menu")).toBe(menu);
    expect(document.activeElement).not.toBe(
      screen.getByRole("textbox", { name: "Journal entry", hidden: true }),
    );
    await user.keyboard("/");
    expect(document.activeElement).not.toBe(
      screen.getByRole("searchbox", { name: "Search entries", hidden: true }),
    );
    await user.keyboard("{Escape}");
    await user.click(
      screen.getByRole("button", { name: "More entry actions" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Delete…" }));
    await screen.findByRole("dialog", { name: "Delete entry" });
    await user.keyboard("c");
    expect(screen.getByRole("dialog", { name: "Delete entry" })).toBeTruthy();
    expect(document.activeElement).not.toBe(
      screen.getByRole("textbox", { name: "Journal entry", hidden: true }),
    );
  });

  it("opens an older note by title when the recent list misses", async () => {
    const user = userEvent.setup();
    seed("20261220-090000-cccc", "[[Résumé Plan#Agenda]]\n");
    const open = vi.fn();
    renderJournal({ onOpenNotePath: open });
    await user.click(
      await screen.findByRole("button", { name: "Résumé Plan#Agenda" }),
    );
    await waitFor(() => expect(open).toHaveBeenCalledWith("meeting.md"));
    expect(mocks.notePathByTitle).toHaveBeenCalledWith("demo", "Résumé Plan");
  });

  it("opens and focuses capture from Archived", async () => {
    const user = userEvent.setup();
    renderJournal();
    await user.click(await screen.findByRole("button", { name: /Archived/ }));
    expect(screen.queryByRole("textbox", { name: "Journal entry" })).toBeNull();
    fireEvent(window, new Event("copper:new-journal-entry"));
    expect(
      await screen.findByRole("textbox", { name: "Journal entry" }),
    ).toHaveFocus();
    expect(screen.getByRole("button", { name: /All entries/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("lists Journal files that could not be read", async () => {
    const user = userEvent.setup();
    mocks.problems = [
      {
        path: ".copper/journal/entries/2026/12/my notes.md",
        reason:
          "The file name is not an entry id like 20261220-094201-a1b2.md.",
      },
    ];
    renderJournal();
    const summary = await screen.findByText("1 Journal file couldn’t be read");
    await user.click(summary);
    expect(
      screen.getByText(".copper/journal/entries/2026/12/my notes.md"),
    ).toBeTruthy();
    expect(screen.getByText(/not an entry id/)).toBeTruthy();
  });

  it("moves Today to Yesterday after local midnight", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2026, 11, 20, 23, 58));
      seed("20261220-235000-aaaa", "Late entry\n");
      const path = journalEntryPath("20261220-235000-aaaa", false);
      mocks.files.set(
        path,
        (mocks.files.get(path) ?? "").replace(
          /created: .*\n/,
          `created: ${new Date(2026, 11, 20, 23, 50).toISOString()}\n`,
        ),
      );
      renderJournal();
      expect(await screen.findByRole("region", { name: "Today" })).toBeTruthy();
      vi.setSystemTime(new Date(2026, 11, 21, 0, 5));
      window.dispatchEvent(new Event("focus"));
      expect(
        await screen.findByRole("region", { name: "Yesterday" }),
      ).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps keyboard focus in place after saving and archiving", async () => {
    const user = userEvent.setup();
    seed("20261220-090000-aaaa", "Older entry\n");
    seed("20261220-100000-bbbb", "Newer entry\n");
    renderJournal();
    await screen.findByText("Newer entry");

    const composer = screen.getByRole("textbox", { name: "Journal entry" });
    await user.type(composer, "Typed and saved");
    await user.keyboard("{Control>}{Enter}{/Control}");
    await screen.findByText("Typed and saved");
    await waitFor(() => expect(document.activeElement).toBe(composer));

    const newer = screen
      .getByText("Newer entry")
      .closest("article") as HTMLElement;
    await user.click(
      within(newer).getByRole("button", { name: "More entry actions" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Archive" }));
    await screen.findByText("Entry archived.");
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByText("Older entry").closest("article"),
      ),
    );
    const older = screen
      .getByText("Older entry")
      .closest("article") as HTMLElement;
    await user.click(
      within(older).getByRole("button", { name: "More entry actions" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Delete…" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete entry" });
    await user.click(
      within(dialog).getByRole("button", { name: "Delete entry" }),
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByText("Typed and saved").closest("article"),
      ),
    );
  });

  it("recovers only the removed path when active copies share an id", async () => {
    const user = userEvent.setup();
    const id = "20261220-090000-bbbb";
    seed(id, "Original\n");
    const path = journalEntryPath(id, false);
    mocks.files.set(
      path.replace("/12/", "/11/"),
      (mocks.files.get(path) ?? "").replace("Original", "Copy"),
    );
    const { client } = renderJournal();
    const original = (await screen.findByText("Original")).closest("article");
    if (!original) throw new Error("Missing original");
    await user.click(
      within(original).getByRole("button", { name: "Edit entry" }),
    );
    await user.type(
      screen.getByRole("textbox", { name: "Edit journal entry" }),
      " draft",
    );
    mocks.files.delete(path);
    await client.invalidateQueries();
    await screen.findByText(/moved to the composer/);
    const composer = screen.getByRole("textbox", { name: "Journal entry" });
    expect(composer).toHaveValue("Original draft");
    expect(screen.getByText("Copy")).toBeTruthy();
    await user.clear(composer);
  });

  it("keeps unsaved edit text when the entry is archived elsewhere", async () => {
    const user = userEvent.setup();
    seed("20261220-090000-aaaa", "Original\n");
    const { client } = renderJournal();
    await screen.findByText("Original");
    await user.click(screen.getByRole("button", { name: "Edit entry" }));
    await user.type(
      screen.getByRole("textbox", { name: "Edit journal entry" }),
      " plus my unsaved words",
    );
    // Another program archives the entry, then the timeline refreshes.
    const from = journalEntryPath("20261220-090000-aaaa", false);
    mocks.files.set(
      journalEntryPath("20261220-090000-aaaa", true),
      mocks.files.get(from) ?? "",
    );
    mocks.files.delete(from);
    await client.invalidateQueries();
    await waitFor(() =>
      expect(
        screen.queryByRole("textbox", { name: "Edit journal entry" }),
      ).toBeNull(),
    );
    expect(
      (
        screen.getByRole("textbox", {
          name: "Journal entry",
        }) as HTMLTextAreaElement
      ).value,
    ).toContain("plus my unsaved words");
    expect(await screen.findByText(/moved to the composer/)).toBeTruthy();
    // Drafts persist for the session; leave the composer empty for the next test.
    await user.clear(screen.getByRole("textbox", { name: "Journal entry" }));
  });

  it("shows every pinned entry even when it is older than the first page", async () => {
    for (let n = 0; n < 120; n += 1) {
      const id = `20261220-${String(80000 + n).padStart(6, "0")}-aaaa`;
      seed(id, `Entry ${n}\n`, n === 0 ? "pinned: true\n" : "");
    }
    renderJournal();
    const pinned = await screen.findByRole("region", { name: "Pinned" });
    expect(within(pinned).getByText("Entry 0")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Show \d+ more/ })).toBeTruthy();
  });

  it("updates the timeline from the save result without refetching the journal", async () => {
    const user = userEvent.setup();
    seed("20261220-090000-aaaa", "Existing\n");
    renderJournal();
    await screen.findByText("Existing");
    expect(mocks.listCalls.count).toBe(1);
    await user.type(
      screen.getByRole("textbox", { name: "Journal entry" }),
      "Fresh entry",
    );
    await user.keyboard("{Control>}{Enter}{/Control}");
    await screen.findByText("Fresh entry");
    await user.click(screen.getAllByRole("button", { name: "Pin entry" })[0]);
    await screen.findByRole("region", { name: "Pinned" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mocks.listCalls.count).toBe(1);
  });

  it("reveals a saved entry hidden by search", async () => {
    const user = userEvent.setup();
    renderJournal();
    await screen.findByText("Your Journal is empty");
    const search = screen.getByRole("searchbox");
    await user.type(search, "meeting");
    await screen.findByText("No entries match your search");
    await user.type(
      screen.getByRole("textbox", { name: "Journal entry" }),
      "Buy milk",
    );
    await user.keyboard("{Meta>}{Enter}{/Meta}");
    await user.click(await screen.findByRole("button", { name: "Show" }));
    expect(await screen.findByText("Buy milk")).toBeTruthy();
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("");
  });

  it.each(["Second", "First", null])(
    "protects a pending edit across remounts with subsequent text %s",
    async (next) => {
      seed("20261220-090000-abcd", "Original");
      const props = { vaultId: `edit-remount-${next}` };
      const first = renderJournal(props);
      const update = copper.journal.updateEntry;
      let finish!: () => void;
      const gate = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const spy = vi
        .spyOn(copper.journal, "updateEntry")
        .mockImplementationOnce(async (...args) => {
          await gate;
          return update(...args);
        });
      const box = () =>
        screen.getByRole("textbox", { name: "Edit journal entry" });
      const save = () =>
        fireEvent.keyDown(box(), { key: "Enter", ctrlKey: true });
      await userEvent.click(
        await screen.findByRole("button", { name: "Edit entry" }),
      );
      fireEvent.change(box(), { target: { value: "First" } });
      save();
      await waitFor(() => expect(spy).toHaveBeenCalledOnce());
      first.unmount();
      const second = renderJournal(props, first.client);
      if (next) {
        fireEvent.change(box(), { target: { value: "" } });
        fireEvent.change(box(), { target: { value: next } });
      } else save();
      await act(async () => {
        finish();
        await spy.mock.results[0].value;
      });
      await waitFor(() => expect(first.client.isMutating()).toBe(0));
      expect(spy).toHaveBeenCalledOnce();
      if (!next)
        expect(
          await screen.findByText("First", { selector: "p" }),
        ).toBeVisible();
      second.unmount();
      renderJournal(props, first.client);
      if (next) {
        expect(box()).toHaveValue(next);
        save();
        expect(await screen.findByText(next, { selector: "p" })).toBeVisible();
        expect(screen.queryByRole("alert")).toBeNull();
      } else
        expect(
          await screen.findByText("First", { selector: "p" }),
        ).toBeVisible();
    },
  );

  it.each(["Second", "First", ""])(
    "keeps only subsequent edits (%s) across remounts during a pending capture",
    async (next) => {
      const props = { vaultId: `pending-capture-${next}` };
      const first = renderJournal(props);
      await screen.findByText("Your Journal is empty");
      const create = copper.journal.createEntry;
      let finish!: () => void;
      const gate = new Promise<void>((resolve) => {
        finish = resolve;
      });
      vi.spyOn(copper.journal, "createEntry").mockImplementationOnce(
        async (...args) => {
          await gate;
          return create(...args);
        },
      );
      const box = () => screen.getByRole("textbox", { name: "Journal entry" });
      fireEvent.change(box(), { target: { value: "First" } });
      fireEvent.keyDown(box(), { key: "Enter", ctrlKey: true });
      await screen.findByText("Saving…");
      first.unmount();
      const second = renderJournal(props, first.client);
      fireEvent.keyDown(box(), { key: "Enter", ctrlKey: true });
      expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
      expect(box()).not.toHaveAttribute("readonly");
      if (next) {
        fireEvent.change(box(), { target: { value: "" } });
        fireEvent.change(box(), { target: { value: next } });
        expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
      }
      finish();
      await screen.findByRole("article");
      expect(copper.journal.createEntry).toHaveBeenCalledOnce();
      expect(box()).toHaveValue(next);
      second.unmount();
      renderJournal(props, first.client);
      expect(box()).toHaveValue(next);
    },
  );

  it.each(["capture", "edit"])(
    "keeps the %s draft after rejecting NUL in preview",
    async (mode) => {
      if (mode === "edit") seed("20261220-090000-aaaa", "Original");
      const before = new Map(mocks.files);
      renderJournal({ vaultId: `invalid-${mode}` });
      if (mode === "edit")
        fireEvent.click(
          await screen.findByRole("button", { name: "Edit entry" }),
        );
      else await screen.findByText("Your Journal is empty");
      const box = screen.getByRole("textbox", {
        name: mode === "edit" ? "Edit journal entry" : "Journal entry",
      });
      const draft = "before\0after";
      fireEvent.change(box, { target: { value: draft } });
      fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
      await screen.findByText(/NUL/);
      expect(box).toHaveValue(draft);
      expect(mocks.files).toEqual(before);
      fireEvent.change(box, { target: { value: "Corrected" } });
      fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
      await screen.findByText("Corrected");
      expect(mocks.files.size).toBe(1);
    },
  );

  it("allows retrying the same draft after a failed capture", async () => {
    vi.spyOn(copper.journal, "createEntry").mockRejectedValueOnce(
      new Error("busy"),
    );
    renderJournal({ vaultId: "failed-capture" });
    await screen.findByText("Your Journal is empty");
    const box = screen.getByRole("textbox", { name: "Journal entry" });
    fireEvent.change(box, { target: { value: "Try again" } });
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    await screen.findByText(/Couldn’t save the entry/);
    expect(box).toHaveValue("Try again");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("article");
    expect(box).toHaveValue("");
  });

  it.each(["same", "different"])(
    "keeps newer work on the %s path when overlapping repairs finish out of order",
    async (pathKind) => {
      const client = new QueryClient();
      const { result } = renderHook(() => useJournalMutations("demo"), {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      });
      mocks.indexPending = true;
      await act(async () => {
        await result.current.create.mutateAsync("Original");
      });
      await waitFor(() => expect(result.current.indexPending).toBe(true));
      let finish!: () => void;
      mocks.indexFile.mockReturnValueOnce(
        new Promise<undefined>((resolve) => {
          finish = () => resolve(undefined);
        }),
      );
      const slow = result.current.repair.mutateAsync();
      await waitFor(() => expect(mocks.indexFile).toHaveBeenCalledOnce());
      await act(async () => {
        await result.current.repair.mutateAsync();
      });
      await waitFor(() => expect(result.current.indexPending).toBe(false));
      const original = result.current.create.data;
      if (!original) throw new Error("Expected an entry");
      await act(async () => {
        if (pathKind === "same") {
          await result.current.update.mutateAsync({
            path: original.path,
            input: { body: "New", expectedHash: original.hash },
          });
        } else {
          await result.current.create.mutateAsync("New");
        }
      });
      await waitFor(() => expect(result.current.indexPending).toBe(true));
      await act(async () => {
        finish();
        await slow;
      });
      await waitFor(() => expect(result.current.repairing).toBe(false));
      expect(result.current.indexPending).toBe(true);
      await act(async () => {
        await result.current.repair.mutateAsync();
      });
      expect(mocks.indexFile).toHaveBeenCalledTimes(3);
      expect(mocks.indexFile).toHaveBeenLastCalledWith(
        "demo",
        pathKind === "same" ? original.path : [...mocks.files.keys()][1],
      );
      await waitFor(() => expect(result.current.indexPending).toBe(false));
    },
  );

  it("checks for unreadable files after leaving during a pending repair", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30000 } },
    });
    const first = renderJournal({}, client);
    await screen.findByText("Your Journal is empty");
    mocks.indexPending = true;
    const box = screen.getByRole("textbox", { name: "Journal entry" });
    fireEvent.change(box, { target: { value: "Repair me" } });
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    let finish!: () => void;
    const gate = new Promise<undefined>((resolve) => {
      finish = () => resolve(undefined);
    });
    mocks.indexFile.mockReturnValueOnce(gate);
    fireEvent.click(
      await screen.findByRole("button", { name: "Retry indexing" }),
    );
    await waitFor(() => expect(mocks.indexFile).toHaveBeenCalledOnce());
    first.unmount();
    const second = renderJournal({}, client);
    const retry = screen.getByRole("button", { name: "Retry indexing" });
    expect(retry).toBeDisabled();
    fireEvent.click(retry);
    expect(mocks.indexFile).toHaveBeenCalledOnce();
    second.unmount();
    mocks.problems = [{ path: [...mocks.files.keys()][0], reason: "Denied" }];
    finish();
    await waitFor(() => expect(client.isMutating()).toBe(0));
    renderJournal({}, client);
    expect(
      screen.getByRole("button", { name: "Retry indexing" }),
    ).toBeEnabled();
    expect(screen.getByText("1 Journal file couldn’t be read")).toBeVisible();
    mocks.problems = [];
    fireEvent.click(screen.getByRole("button", { name: "Retry indexing" }));
    await screen.findByText("Entry indexed.");
    expect(screen.queryByText("1 Journal file couldn’t be read")).toBeNull();
  });

  it("retries a failed warning lookup without hiding readable entries", async () => {
    seed("20261220-090000-aaaa", "Readable");
    mocks.problems = [{ path: "bad.md", reason: "Malformed" }];
    vi.spyOn(copper.journal, "listProblems").mockRejectedValueOnce(
      new Error("busy"),
    );
    renderJournal();
    await screen.findByText("Readable");
    fireEvent.click(
      await screen.findByRole("button", { name: "Retry loading warnings" }),
    );
    await screen.findByText("1 Journal file couldn’t be read");
    expect(
      screen.queryByRole("button", { name: "Retry loading warnings" }),
    ).toBeNull();
    expect(mocks.listCalls.count).toBe(1);
  });

  it("clears a committed capture and retries only its index", async () => {
    mocks.indexPending = true;
    mocks.indexFile.mockRejectedValueOnce(new Error("busy"));
    const user = userEvent.setup();
    renderJournal();
    await screen.findByText("Your Journal is empty");
    const box = screen.getByRole("textbox", { name: "Journal entry" });
    await user.type(box, "Only once");
    await user.keyboard("{Meta>}{Enter}{/Meta}");
    expect((await screen.findByRole("alert")).textContent).toContain(
      "saved to disk",
    );
    expect((box as HTMLTextAreaElement).value).toBe("");
    const [path] = mocks.files.keys();
    for (let i = 0; i < 2; i++)
      await user.click(
        await screen.findByRole("button", { name: "Retry indexing" }),
      );
    await screen.findByText("Entry indexed.");
    expect([...mocks.files.keys()]).toEqual([path]);
    expect(mocks.indexFile).toHaveBeenCalledTimes(2);
    expect(mocks.indexFile).toHaveBeenLastCalledWith("demo", path);
  });

  it("preserves first-line Markdown code on capture", async () => {
    renderJournal();
    await screen.findByText("Your Journal is empty");
    const body = "    - [ ] example #work";
    const box = screen.getByRole("textbox", { name: "Journal entry" });
    fireEvent.change(box, { target: { value: body } });
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    const card = await screen.findByRole("article");
    expect([...mocks.files.values()][0]).toContain(body);
    expect(within(card).queryByRole("checkbox")).toBeNull();
    expect(within(card).queryByRole("button", { name: "#work" })).toBeNull();
  });

  it("captures an entry with the keyboard and shows it in today's timeline", async () => {
    const user = userEvent.setup();
    renderJournal();
    expect(await screen.findByText("Your Journal is empty")).toBeTruthy();

    const composer = screen.getByRole("textbox", { name: "Journal entry" });
    await user.type(composer, "Ship the board #copper/ux");
    await user.keyboard("{Meta>}{Enter}{/Meta}");

    const timeline = await screen.findByRole("region", { name: "Today" });
    expect(within(timeline).getByText("Ship the board")).toBeTruthy();
    expect((composer as HTMLTextAreaElement).value).toBe("");
    expect(screen.getByRole("button", { name: /ux\s*1/ })).toBeTruthy();
    expect(screen.getByText("Day streak").nextSibling?.textContent).toBe("1");
  });

  it.each(["2026", "a-"])(
    "treats #%s as a filter-only parent when capturing",
    async (parent) => {
      const user = userEvent.setup();
      seed("20261220-090000-aaaa", `Plan #${parent}/work`);
      renderJournal();
      await user.click(await screen.findByTitle(`#${parent}`));
      const box = screen.getByRole("textbox", { name: "Journal entry" });
      expect(box.getAttribute("placeholder")).toContain("All entries");
      await user.type(box, "Quick thought");
      await user.keyboard("{Meta>}{Enter}{/Meta}");
      await user.click(await screen.findByRole("button", { name: "Show" }));
      expect(await screen.findByText("Quick thought")).toBeTruthy();
      expect(
        [...mocks.files.values()]
          .find((text) => text.includes("Quick thought"))
          ?.trimEnd(),
      ).toMatch(/Quick thought$/);
    },
  );

  it("toggles a checklist item, filters by tag and pins an entry", async () => {
    const user = userEvent.setup();
    seed("20261220-090000-aaaa", "Plan #work\n- [ ] Draft\n- [x] Review\n");
    seed("20261220-080000-bbbb", "Unrelated #home\n");
    renderJournal();

    const draft = await screen.findByRole("checkbox", { name: "Draft" });
    await user.click(draft);
    await waitFor(() =>
      expect(
        mocks.files.get(journalEntryPath("20261220-090000-aaaa", false)),
      ).toContain("- [x] Draft"),
    );

    await user.click(screen.getAllByRole("button", { name: "#work" })[0]);
    expect(
      await screen.findByRole("heading", { level: 1, name: /#work/ }),
    ).toBeTruthy();
    expect(screen.queryByText(/Unrelated/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Pin entry" }));
    expect(await screen.findByRole("region", { name: "Pinned" })).toBeTruthy();
    expect(
      mocks.files.get(journalEntryPath("20261220-090000-aaaa", false)),
    ).toContain("pinned: true");
  });

  it("keeps the draft and reports a conflict when the file changed on disk", async () => {
    const user = userEvent.setup();
    seed("20261220-090000-aaaa", "Original\n");
    renderJournal();
    await screen.findByText("Original");

    await user.click(screen.getByRole("button", { name: "Edit entry" }));
    const editor = screen.getByRole("textbox", { name: "Edit journal entry" });
    await user.clear(editor);
    await user.type(editor, "Mine");
    const path = journalEntryPath("20261220-090000-aaaa", false);
    mocks.files.set(path, `${mocks.files.get(path)}Theirs\n`);
    const calls = mocks.listCalls.count;
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(mocks.listCalls.count).toBe(calls + 1);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "changed on disk",
    );
    expect(
      (
        screen.getByRole("textbox", {
          name: "Edit journal entry",
        }) as HTMLTextAreaElement
      ).value,
    ).toBe("Mine");
    expect(mocks.files.get(path)).toContain("Theirs");

    // The latest disk version is shown next to the kept draft.
    const conflict = await screen.findByRole("alert");
    await within(conflict).findByText(/Theirs/);

    // Saving again must not silently replace the change made elsewhere.
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByRole("alert");
    expect(mocks.files.get(path)).toContain("Theirs");
    expect(mocks.files.get(path)).not.toContain("Mine");

    // Replacing is an explicit choice.
    await user.click(screen.getByRole("button", { name: "Replace with mine" }));
    await waitFor(() => expect(mocks.files.get(path)).toContain("Mine"));
    expect(mocks.files.get(path)).not.toContain("Theirs");
    expect(
      screen.queryByRole("textbox", { name: "Edit journal entry" }),
    ).toBeNull();
  });

  it("can discard an edit after a conflict", async () => {
    const user = userEvent.setup();
    seed("20261220-090000-aaaa", "Original\n");
    renderJournal();
    await screen.findByText("Original");
    await user.click(screen.getByRole("button", { name: "Edit entry" }));
    await user.type(
      screen.getByRole("textbox", { name: "Edit journal entry" }),
      " mine",
    );
    const path = journalEntryPath("20261220-090000-aaaa", false);
    mocks.files.set(path, `${mocks.files.get(path)}Theirs\n`);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await user.click(
      await screen.findByRole("button", { name: "Discard my changes" }),
    );
    expect(
      screen.queryByRole("textbox", { name: "Edit journal entry" }),
    ).toBeNull();
    expect(mocks.files.get(path)).toContain("Theirs");
    expect(mocks.files.get(path)).not.toContain("mine");
  });

  it("reuses the issue after an archive collision and reload", async () => {
    const { dispatchPreviewTask } = await import(
      "@/preview/preview-task-service"
    );
    const user = userEvent.setup();
    const id = "20261220-090000-aabb";
    seed(id, "Collision\n");
    const active = journalEntryPath(id, false);
    const archived = journalEntryPath(id, true);
    mocks.files.set(archived, mocks.files.get(active) ?? "");
    const convert = async () => {
      mocks.createIssue.mockImplementationOnce(
        async (_, input) =>
          dispatchPreviewTask("create_issue", input, mocks.files, "ISSUE") as {
            id: string;
            title: string;
          },
      );
      await user.click(
        await screen.findByRole("button", { name: "More entry actions" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: "Convert to issue" }),
      );
    };
    const first = renderJournal();
    await convert();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Created ISSUE-1",
    );
    expect(mocks.files.has(active)).toBe(true);
    first.unmount();
    mocks.files.delete(archived);
    renderJournal();
    await convert();
    await screen.findByText(/Converted to ISSUE-/);
    expect(mocks.files.has(active)).toBe(false);
    expect(mocks.files.has(archived)).toBe(true);
    expect(
      [...mocks.files.keys()].filter((path) => path.includes("/issues/")),
    ).toHaveLength(1);
  });

  it("keeps a newer edit active during conversion and links to the issue", async () => {
    const user = userEvent.setup();
    const id = "20261220-090000-aaab";
    seed(id, "Original\n");
    mocks.createIssue.mockImplementationOnce(async (_, input) => {
      seed(id, "Newer text\n");
      return { id: "ISSUE-8", title: input.title };
    });
    const onOpenIssue = vi.fn();
    renderJournal({ onOpenIssue });
    await user.click(
      await screen.findByRole("button", { name: "More entry actions" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Convert to issue" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Created ISSUE-8");
    expect(await screen.findByText("Newer text")).toBeTruthy();
    expect(mocks.files.has(journalEntryPath(id, true))).toBe(false);
    await user.click(within(alert).getByRole("button", { name: "Open issue" }));
    expect(onOpenIssue).toHaveBeenCalledWith("ISSUE-8");
  });

  it("reports a created issue when archiving the converted entry fails", async () => {
    const user = userEvent.setup();
    seed("20261220-090000-aaaa", "Turn into issue\n");
    const path = journalEntryPath("20261220-090000-aaaa", false);
    mocks.createIssue.mockImplementationOnce(async (_vaultId, input) => {
      // Something else removes the entry before it can be archived.
      mocks.files.delete(path);
      return { id: "ISSUE-9", title: input.title };
    });
    const onOpenIssue = vi.fn();
    renderJournal({ onOpenIssue });
    await user.click(
      await screen.findByRole("button", { name: "More entry actions" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Convert to issue" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Created ISSUE-9");
    expect(alert.textContent).toContain("not archived");
    await user.click(within(alert).getByRole("button", { name: "Open issue" }));
    expect(onOpenIssue).toHaveBeenCalledWith("ISSUE-9");
    expect(mocks.createIssue).toHaveBeenCalledTimes(1);
  });

  describe("promotion lifecycle", () => {
    function deferred() {
      let resolve!: () => void;
      const promise = new Promise<void>((finish) => {
        resolve = finish;
      });
      return { promise, resolve };
    }

    async function promote(user: ReturnType<typeof userEvent.setup>) {
      await user.click(
        await screen.findByRole("button", { name: "More entry actions" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: "Promote to note" }),
      );
    }

    it.each(["creation", "indexing", "refresh"])(
      "blocks repeated promotion across remounts during %s",
      async (stage) => {
        const user = userEvent.setup();
        seed("20261220-090000-aaaa", "Plan");
        const gate = deferred();
        const onCreateNote = vi.fn(async () => {
          if (stage === "creation") await gate.promise;
          return "Plan.md";
        });
        const onOpenNotePath = vi.fn();
        const props = {
          vaultId: `pending-${stage}`,
          onCreateNote,
          onOpenNotePath,
        };
        const first = renderJournal(props);
        if (stage === "indexing")
          mocks.indexFile.mockImplementationOnce(async () => {
            await gate.promise;
          });
        const refresh = vi.spyOn(first.client, "invalidateQueries");
        if (stage === "refresh") refresh.mockReturnValueOnce(gate.promise);
        await promote(user);
        expect(
          stage === "creation"
            ? onCreateNote
            : stage === "indexing"
              ? mocks.indexFile
              : refresh,
        ).toHaveBeenCalledOnce();
        first.unmount();
        renderJournal(props, first.client);
        const button = await screen.findByRole("button", {
          name: "More entry actions",
        });
        try {
          if (!button.hasAttribute("disabled")) await promote(user);
          expect(onCreateNote).toHaveBeenCalledOnce();
          expect(button).toBeDisabled();
        } finally {
          await act(async () => {
            gate.resolve();
            await gate.promise;
          });
        }
        await waitFor(() => expect(button).toBeEnabled());
        expect(mocks.indexFile).toHaveBeenCalledOnce();
        expect(refresh).toHaveBeenCalledOnce();
        expect(onOpenNotePath).not.toHaveBeenCalled();
      },
    );

    it("finishes indexing without late promotion navigation after leaving", async () => {
      const user = userEvent.setup();
      seed("20261220-090000-abcd", "Plan");
      const gate = deferred();
      const onOpenNotePath = vi.fn();
      const first = renderJournal({ onOpenNotePath });
      const refresh = vi
        .spyOn(first.client, "invalidateQueries")
        .mockReturnValueOnce(gate.promise);
      await promote(user);
      expect(refresh).toHaveBeenCalledOnce();
      first.unmount();
      await act(async () => {
        gate.resolve();
        await gate.promise;
      });
      expect(onOpenNotePath).not.toHaveBeenCalled();
    });

    it("ignores a delayed Open note read after leaving", async () => {
      const user = userEvent.setup();
      seed("20261220-090000-aaaa", "Plan");
      const gate = deferred();
      const onOpenNotePath = vi.fn();
      const first = renderJournal({ vaultId: "late-open", onOpenNotePath });
      mocks.indexFile.mockRejectedValueOnce(new Error("Busy"));
      await promote(user);
      mocks.read.mockImplementationOnce(async () => {
        await gate.promise;
        return ["Plan", { hash: "revision" }];
      });
      await user.click(
        await screen.findByRole("button", { name: "Open note" }),
      );
      expect(mocks.read).toHaveBeenCalledOnce();
      first.unmount();
      await act(async () => {
        gate.resolve();
        await gate.promise;
      });
      expect(onOpenNotePath).not.toHaveBeenCalled();
    });

    it("leaves a newer Journal view active after a superseded promotion", async () => {
      const user = userEvent.setup();
      seed("20261220-090000-aaaa", "Plan");
      const gate = deferred();
      const onOpenNotePath = vi.fn();
      renderJournal({ vaultId: "view-change", onOpenNotePath });
      mocks.indexFile.mockImplementationOnce(async () => {
        await gate.promise;
      });
      await promote(user);
      await user.click(screen.getByRole("button", { name: /^Today/ }));
      await act(async () => {
        gate.resolve();
        await gate.promise;
      });
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "More entry actions" }),
        ).toBeEnabled(),
      );
      expect(onOpenNotePath).not.toHaveBeenCalled();
    });

    it("ignores a superseded promotion when a newer link opens", async () => {
      const user = userEvent.setup();
      seed("20261220-090000-aaaa", "Plan [[Meeting]]");
      const gate = deferred();
      const onOpenNotePath = vi.fn();
      renderJournal({ vaultId: "newer-link", onOpenNotePath });
      mocks.indexFile.mockImplementationOnce(async () => {
        await gate.promise;
      });
      await promote(user);
      await user.click(screen.getByRole("button", { name: "Meeting" }));
      await waitFor(() =>
        expect(onOpenNotePath).toHaveBeenCalledWith("meeting.md"),
      );
      await act(async () => {
        gate.resolve();
        await gate.promise;
      });
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "More entry actions" }),
        ).toBeEnabled(),
      );
      expect(onOpenNotePath).toHaveBeenCalledOnce();
    });
  });

  it.each(["Promote to note", "Open note"])(
    "offers explicit recovery for a missing promoted note via %s",
    async (action) => {
      const user = userEvent.setup();
      seed("20261220-090000-abcd", "Plan");
      const onCreateNote = vi
        .fn()
        .mockResolvedValueOnce("Plan.md")
        .mockResolvedValueOnce("Plan 2.md");
      const onOpenNotePath = vi.fn();
      mocks.indexFile.mockRejectedValueOnce(new Error("Index busy"));
      renderJournal({
        vaultId: `lost-${action}`,
        onCreateNote,
        onOpenNotePath,
      });
      async function promote() {
        await user.click(
          await screen.findByRole("button", { name: "More entry actions" }),
        );
        await user.click(
          await screen.findByRole("menuitem", { name: "Promote to note" }),
        );
      }
      await promote();
      const open = await screen.findByRole("button", { name: "Open note" });
      mocks.read.mockRejectedValueOnce(
        Object.assign(new Error("Missing"), { code: "not_found" }),
      );
      if (action === "Open note") await user.click(open);
      else await promote();
      expect(onOpenNotePath).not.toHaveBeenCalled();
      expect(onCreateNote).toHaveBeenCalledTimes(1);
      const create = await screen.findByRole("button", {
        name: "Create new note",
      });
      expect(screen.getByRole("alert")).toHaveTextContent("Plan.md");
      await user.click(create);
      await waitFor(() =>
        expect(onOpenNotePath).toHaveBeenCalledWith("Plan 2.md"),
      );
      expect(onCreateNote).toHaveBeenCalledTimes(2);
    },
  );

  it("retries indexing the created note without creating another copy", async () => {
    const user = userEvent.setup();
    seed("20261220-090000-aaaa", "Plan");
    const onCreateNote = vi.fn(async () => "Plan.md");
    const onOpenNotePath = vi.fn();
    mocks.indexFile.mockRejectedValueOnce(new Error("Index busy"));
    const first = renderJournal({ onCreateNote, onOpenNotePath });
    await screen.findByText("Plan");
    const promote = async () => {
      await user.click(
        screen.getByRole("button", { name: "More entry actions" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: "Promote to note" }),
      );
    };
    await promote();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Created Plan.md",
    );
    const open = screen.getByRole("button", { name: "Open note" });
    expect(open).toBeTruthy();
    mocks.read.mockRejectedValueOnce(new Error("Access denied"));
    await user.click(open);
    expect(await screen.findByRole("alert")).toHaveTextContent("Access denied");
    expect(
      screen.queryByRole("button", { name: "Create new note" }),
    ).toBeNull();
    expect(onOpenNotePath).not.toHaveBeenCalled();
    first.unmount();
    renderJournal({ onCreateNote, onOpenNotePath });
    await screen.findByText("Plan");
    await promote();
    await waitFor(() => expect(onOpenNotePath).toHaveBeenCalledWith("Plan.md"));
    expect(onCreateNote).toHaveBeenCalledTimes(1);
    expect(mocks.indexFile).toHaveBeenCalledTimes(2);
    expect(mocks.indexFile).toHaveBeenLastCalledWith("demo", "Plan.md");
  });

  it("keeps the converted issue link and repairs both paths without converting twice", async () => {
    const user = userEvent.setup();
    const id = "20261220-090000-aaaa";
    seed(id, "Convert once");
    mocks.indexPending = true;
    const onOpenIssue = vi.fn();
    const first = renderJournal({ onOpenIssue });
    await user.click(
      await screen.findByRole("button", { name: "More entry actions" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Convert to issue" }),
    );
    await screen.findByText(/The entry was archived/);
    await user.click(screen.getByRole("button", { name: "Open issue" }));
    expect(onOpenIssue).toHaveBeenCalledWith("ISSUE-7");
    first.unmount();
    renderJournal({}, first.client);
    await user.click(
      await screen.findByRole("button", { name: "Retry indexing" }),
    );
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(mocks.indexFile).toHaveBeenCalledWith(
      "demo",
      journalEntryPath(id, false),
    );
    expect(mocks.indexFile).toHaveBeenCalledWith(
      "demo",
      journalEntryPath(id, true),
    );
    expect(mocks.createIssue).toHaveBeenCalledTimes(1);
  });

  it("archives, restores, converts and deletes entries", async () => {
    const user = userEvent.setup();
    const onOpenIssue = vi.fn();
    seed("20261220-090000-aaaa", "Call the bank\n");
    seed("20261220-080000-bbbb", "Turn into issue\n");
    renderJournal({ onOpenIssue });
    await screen.findByText("Call the bank");

    const card = (text: string) =>
      screen.getByText(text).closest("article") as HTMLElement;
    await user.click(
      within(card("Call the bank")).getByRole("button", {
        name: "More entry actions",
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Archive" }));
    expect(await screen.findByText("Entry archived.")).toBeTruthy();
    expect(
      mocks.files.has(journalEntryPath("20261220-090000-aaaa", true)),
    ).toBe(true);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(
        mocks.files.has(journalEntryPath("20261220-090000-aaaa", false)),
      ).toBe(true),
    );

    await user.click(
      within(card("Turn into issue")).getByRole("button", {
        name: "More entry actions",
      }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Convert to issue" }),
    );
    expect(await screen.findByText(/Converted to ISSUE-7/)).toBeTruthy();
    expect(mocks.createIssue).toHaveBeenCalledWith("demo", {
      title: "Turn into issue",
      journalSource: expect.stringContaining(".md@"),
      body: "Turn into issue\n",
    });
    await user.click(screen.getByRole("button", { name: "Open issue" }));
    expect(onOpenIssue).toHaveBeenCalledWith("ISSUE-7");

    await user.click(
      within(card("Call the bank")).getByRole("button", {
        name: "More entry actions",
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Delete…" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete entry" });
    await user.click(
      within(dialog).getByRole("button", { name: "Delete entry" }),
    );
    await waitFor(() => expect(screen.queryByText("Call the bank")).toBeNull());
    expect(mocks.files.size).toBe(1);
  });
});

describe("JournalMarkdown", () => {
  it("keeps tags and wikilinks inside link labels noninteractive", () => {
    render(
      <JournalMarkdown source="[read **more #work**](https://example.com) [see [[Plan]]](https://example.org) #outside [[Other]]" />,
    );
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveTextContent("read more #work");
    expect(links[1]).toHaveTextContent("see [[Plan]]");
    expect(links[1]).toHaveAttribute("href", "https://example.org/");
    for (const link of links)
      expect(within(link).queryByRole("button")).toBeNull();
    expect(
      screen.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(["#outside", "Other"]);
  });

  it("uses the explicit destination when a link label contains a URL", () => {
    render(
      <JournalMarkdown
        source={
          "[https://label.example](https://actual.example) [**https://second.example**](javascript:alert(1))"
        }
      />,
    );
    expect(
      screen
        .getByRole("link", { name: "https://label.example" })
        .getAttribute("href"),
    ).toBe("https://actual.example/");
    expect(screen.getByText("https://second.example")).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("keeps autolinks and formatted URLs visible without duplicating link destinations", () => {
    const { container } = render(
      <JournalMarkdown
        source={
          "<https://example.com/a>\n\n- [ ] Read https://example.com/b\n\n**https://example.com/c**\n\n[Label](https://example.com/d) <me@example.com>"
        }
      />,
    );
    for (const suffix of ["a", "b", "c"]) {
      const url = `https://example.com/${suffix}`;
      expect(screen.getByRole("link", { name: url }).getAttribute("href")).toBe(
        url,
      );
    }
    expect(
      screen.getByRole("link", { name: "Label" }).getAttribute("href"),
    ).toBe("https://example.com/d");
    expect(container.textContent).not.toContain("example.com/d");
    expect(container.textContent).toContain("me@example.com");
    expect(screen.getAllByRole("link")).toHaveLength(4);
  });

  it("renders Markdown safely with interactive tags, links and checklists", async () => {
    const user = userEvent.setup();
    const onToggleTask = vi.fn();
    const onSelectTag = vi.fn();
    const onOpenWikilink = vi.fn();
    const { container } = render(
      <JournalMarkdown
        source={
          "Read [[Copper|the app]] #Idea\n\n- [ ] first\n- [x] second\n\n<img src=x onerror=alert(1)> [bad](javascript:alert(1)) https://example.com"
        }
        onToggleTask={onToggleTask}
        onSelectTag={onSelectTag}
        onOpenWikilink={onOpenWikilink}
      />,
    );
    await user.click(screen.getByRole("button", { name: "the app" }));
    expect(onOpenWikilink).toHaveBeenCalledWith("Copper");
    await user.click(screen.getByRole("button", { name: "#Idea" }));
    expect(onSelectTag).toHaveBeenCalledWith("idea");
    await user.click(screen.getByRole("checkbox", { name: "second" }));
    expect(onToggleTask).toHaveBeenCalledWith(3);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByRole("link", { name: "bad" })).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "https://example.com" })
        .getAttribute("href"),
    ).toBe("https://example.com/");
  });
});

describe("JournalMarkdown checklists and headings", () => {
  it("does not rescan the entry for each checkbox and targets the last task", () => {
    const body = `Intro\n\n${"- [ ] item\n".repeat(128)}`;
    const toggle = vi.fn();
    // Bound character reads instead of depending on machine-specific timings.
    const reads = vi.spyOn(String.prototype, "charCodeAt");
    try {
      render(<JournalMarkdown source={body} onToggleTask={toggle} />);
      expect(
        reads.mock.contexts.filter((value) => value === body).length,
      ).toBeLessThan(body.length * 10);
    } finally {
      reads.mockRestore();
    }
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(128);
    fireEvent.click(boxes[127]);
    expect(toggle).toHaveBeenCalledWith(129);
  });

  it("toggles checklist items in numbered lists and quotes", async () => {
    const user = userEvent.setup();
    const body = "Plan\n1. [ ] numbered\n> - [ ] quoted\n- [ ] plain\n";
    const lines: number[] = [];
    render(
      <JournalMarkdown
        source={body}
        onToggleTask={(line) => lines.push(line)}
      />,
    );
    for (const name of ["numbered", "quoted", "plain"])
      await user.click(screen.getByRole("checkbox", { name }));
    expect(lines).toEqual([1, 2, 3]);
    expect(toggleJournalChecklistLine(body, 1)).toContain("1. [x] numbered");
    expect(toggleJournalChecklistLine(body, 2)).toContain("> - [x] quoted");
    expect(journalChecklistCounts(body)).toEqual({ open: 3, done: 0 });
  });

  it("does not turn hashtags inside headings into tag links", () => {
    render(
      <JournalMarkdown
        source={"# Plan #work\nBody #idea\n"}
        onSelectTag={() => undefined}
      />,
    );
    expect(screen.queryByRole("button", { name: "#work" })).toBeNull();
    expect(screen.getByRole("button", { name: "#idea" })).toBeTruthy();
  });
});
