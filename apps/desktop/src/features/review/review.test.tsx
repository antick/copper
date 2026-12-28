import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/app/query-client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { setAssistantReady } from "@/features/assistant/assistant-store";
import { toggleReview } from "@/features/review/queries";
import { ReviewPane } from "@/features/review/review-pane";
import { questionOf } from "@/features/review/use-review-question";
import { changeVaultFile } from "@/features/vault/vault-files";
import { isHiddenPath } from "@/lib/copper/attachment-folder";
import { moveDay } from "../../../shared/calendar";
import { localDay } from "../../../shared/local-day";
import {
  addToReview,
  answerReview,
  type ReviewData,
  type ReviewedNote,
} from "../../../shared/note-review";

vi.mock("@/features/editor/copper-editor", () => ({
  CopperEditor: ({ path, reading }: { path: string; reading: boolean }) => (
    <p>{`${reading ? "Reader" : "Editor"} of ${path}`}</p>
  ),
}));
const settings = vi.hoisted(() => ({
  reviewQuestions: false,
  previewRequests: false,
  templatesFolder: "Templates",
  hiddenFolders: [] as string[],
}));
vi.mock("@/features/settings/settings-provider", () => ({
  useSettings: () => settings,
}));
const notice = vi.hoisted(() => vi.fn());
vi.mock("@/components/shell/notice", () => ({ showNotice: notice }));

const vaultId = "a".repeat(64);
const today = localDay();
let disk: { data: ReviewData | null; revision: number };
let texts: Map<string, string>;
/** Notes that only the file tree lists, because many others are newer. */
let tree: string[];
let assistant: (args: Record<string, unknown>) => Promise<unknown>;
/** Runs once, after the next read of the file. */
let elsewhere: (() => void) | undefined;
const calls = vi.fn();

const note = (path: string, change: Partial<ReviewedNote> = {}) => ({
  path,
  due: today,
  days: 4,
  ...change,
});
const put = (...notes: ReviewedNote[]) => {
  disk = { data: { version: 1, notes }, revision: disk.revision + 1 };
};
const saved = (path: string) =>
  disk.data?.notes.find((item) => item.path === path);

beforeEach(() => {
  queryClient.clear();
  notice.mockClear();
  calls.mockClear();
  setAssistantReady(false);
  Object.assign(settings, {
    reviewQuestions: false,
    previewRequests: false,
    hiddenFolders: [],
  });
  disk = { data: null, revision: 0 };
  elsewhere = undefined;
  tree = [];
  texts = new Map([
    ["Ideas/ask.md", "---\nx: 1\n---\nAsk well."],
    ["Ideas/walk.md", "Walk more."],
    ["other.md", "Other."],
  ]);
  assistant = async () => ({ text: "**Why** ask?\nMore" });
  window.copperDesktop = {
    on: () => () => undefined,
    invoke: async (command: string, args: Record<string, unknown>) => {
      calls(command, args);
      if (command === "load_review") {
        const answer = {
          data: disk.data && structuredClone(disk.data),
          revision: String(disk.revision),
        };
        elsewhere?.();
        elsewhere = undefined;
        return answer;
      }
      if (command === "save_review") {
        if (args.revision !== String(disk.revision))
          throw Object.assign(new Error("changed"), {
            code: "vault_file_changed",
          });
        disk = {
          data: JSON.parse(String(args.raw)),
          revision: disk.revision + 1,
        };
        return String(disk.revision);
      }
      if (command === "read_file") {
        const text = texts.get(String(args.path));
        if (text === undefined)
          throw Object.assign(new Error("gone"), { code: "not_found" });
        return [text, { path: args.path, hash: text }];
      }
      if (command === "list_note_records")
        return [{ path: "Ideas/202601.md", title: "How leaves make sugar" }];
      if (command === "list_notes")
        return [...texts.keys()]
          .filter((path) => !isHiddenPath(path, settings.hiddenFolders))
          .map((path) => ({
            path,
            title: path === "Ideas/ask.md" ? "Ask better" : path.slice(0, -3),
            snippet: "",
            tags: [],
          }));
      if (command === "vault_tree")
        return {
          name: "Vault",
          path: "",
          kind: "directory",
          children: tree.map((path) => ({
            name: path.split("/").at(-1),
            path,
            kind: "file",
            fileKind: "markdown",
          })),
        };
      if (command === "assistant_run") return assistant(args);
      return null;
    },
  } as unknown as typeof window.copperDesktop;
});

const show = (onOpen = vi.fn()) =>
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ReviewPane vaultId={vaultId} onOpen={onOpen} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
const press = (key: string, more = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key, ...more });
const sent = (command: string) =>
  calls.mock.calls.filter(([name]) => name === command);

describe("the review page", () => {
  it("goes through the notes with the keyboard and takes an answer back", async () => {
    put(note("Ideas/ask.md", { due: moveDay(today, -2) }), note("other.md"));
    show();
    await screen.findByRole("heading", { name: "Ask better" });
    expect(screen.getByRole("status")).toHaveTextContent("1 of 2");
    const button = screen.getByRole("button", { name: "Show the note" });
    expect(button).toHaveFocus();
    // An answer before the note was seen does nothing.
    press("3");
    button.blur();
    press(" ");
    expect(screen.getByText("Reader of Ideas/ask.md")).toBeVisible();
    const answers = screen.getByRole("group", { name: /Ask better/ });
    expect(answers).toHaveFocus();
    expect(
      within(answers)
        .getAllByRole("button")
        .map((item) => item.textContent),
    ).toEqual([
      "Forgot 11 day",
      "Hard 25 days",
      "Good 310 days",
      "Easy 416 days",
    ]);
    press("3");
    await screen.findByRole("heading", { name: "other" });
    expect(screen.getByRole("status")).toHaveTextContent("2 of 2");
    expect(saved("Ideas/ask.md")).toMatchObject({
      days: 10,
      due: moveDay(today, 10),
      last: today,
    });

    press("z", { ctrlKey: true });
    await screen.findByRole("heading", { name: "Ask better" });
    expect(saved("Ideas/ask.md")).toEqual(
      note("Ideas/ask.md", { due: moveDay(today, -2) }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("1 of 2");
    expect(
      screen.queryByRole("button", { name: "Undo last answer" }),
    ).toBeNull();
  });

  it("ends with a screen that can undo, and forgets for one day", async () => {
    put(note("other.md"));
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: "Show the note" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Forgot/ }));
    const end = await screen.findByRole("heading", { name: "Done for today" });
    expect(end).toHaveFocus();
    expect(screen.getByText(/went over 1 note\..*Tomorrow/)).toBeVisible();
    expect(saved("other.md")?.due).toBe(moveDay(today, 1));
    fireEvent.click(screen.getByRole("button", { name: "Undo last answer" }));
    await screen.findByRole("heading", { name: "other" });
  });

  it("keeps an answer that another computer gave first", async () => {
    put(note("other.md"));
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: "Show the note" }),
    );
    const theirs = note("other.md", {
      days: 25,
      due: moveDay(today, 25),
      last: today,
    });
    put(theirs);
    press("3");
    await waitFor(() =>
      expect(notice).toHaveBeenCalledWith({
        text: expect.stringContaining("answered somewhere else"),
      }),
    );
    expect(saved("other.md")).toEqual(theirs);
    expect(sent("save_review")).toHaveLength(0);
  });

  it("does not take keys from a field", async () => {
    put(note("other.md"));
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: "Show the note" }),
    );
    const field = document.createElement("input");
    document.body.append(field);
    fireEvent.keyDown(field, { key: "1" });
    field.remove();
    expect(screen.getByText("Reader of other.md")).toBeVisible();
    expect(sent("save_review")).toHaveLength(0);
  });

  it("takes nothing out with Space when the file of a note is gone", async () => {
    put(note("lost.md", { due: moveDay(today, -9) }), note("other.md"));
    show();
    await screen.findByRole("alert");
    await userEvent.keyboard(" ");
    await screen.findByRole("heading", { name: "other" });
    expect(saved("lost.md")).toBeDefined();
  });

  it("offers to take out a note that is gone, or to leave it for later", async () => {
    put(note("lost.md", { due: moveDay(today, -9) }), note("other.md"));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("no file");
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    await screen.findByRole("heading", { name: "other" });
    expect(saved("lost.md")).toBeDefined();
  });

  it("knows the titles of old notes in a large Vault", async () => {
    tree = ["Ideas/202601.md"];
    put(note("Ideas/202601.md"));
    show();
    await screen.findByRole("heading", { name: "How leaves make sugar" });
    fireEvent.click(
      screen.getAllByRole("button", { name: "All notes in review" })[0],
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Remove How leaves make sugar from review",
      }),
    );
    await screen.findByText("No notes in review yet.");
    // The message says what the list said.
    expect(notice.mock.lastCall?.[0].text).toContain("How leaves make sugar");
    const field = screen.getByLabelText("Add a note to review");
    fireEvent.change(field, { target: { value: "how leaves make sugar" } });
    fireEvent.submit(field);
    await waitFor(() => expect(saved("Ideas/202601.md")).toBeDefined());
  });

  it("leaves out notes in hidden folders and keeps their schedule", async () => {
    settings.hiddenFolders = ["Ideas"];
    tree = ["Ideas/ask.md", "other.md"];
    put(note("Ideas/ask.md"), note("other.md"));
    show();
    await screen.findByRole("heading", { name: "other" });
    expect(screen.getByRole("status")).toHaveTextContent("1 of 1");
    fireEvent.click(
      screen.getAllByRole("button", { name: "All notes in review" })[0],
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Remove other from review" }),
    );
    await screen.findByText("No notes in review yet.");
    // Its name finds nothing, so adding it can't take it out.
    const field = screen.getByLabelText("Add a note to review");
    for (const name of ["ask", "Ideas/ask.md"]) {
      fireEvent.change(field, { target: { value: name } });
      fireEvent.submit(field);
      expect(screen.getByRole("alert")).toHaveTextContent("no note called");
    }
    expect(saved("Ideas/ask.md")).toBeDefined();
  });

  it("adds and removes notes on its list", async () => {
    show();
    await screen.findByRole("heading", { name: "Nothing to review today" });
    fireEvent.click(
      screen.getAllByRole("button", { name: "All notes in review" })[0],
    );
    const field = screen.getByLabelText("Add a note to review");
    await waitFor(() =>
      expect(document.querySelectorAll("datalist option")).toHaveLength(3),
    );
    fireEvent.change(field, { target: { value: "nothing like it" } });
    fireEvent.submit(field);
    expect(screen.getByRole("alert")).toHaveTextContent("no note called");
    fireEvent.change(field, { target: { value: "Ask better" } });
    fireEvent.submit(field);
    const remove = await screen.findByRole("button", {
      name: "Remove Ask better from review",
    });
    expect(saved("Ideas/ask.md")).toEqual({
      path: "Ideas/ask.md",
      due: moveDay(today, 1),
      days: 0,
    });
    fireEvent.click(remove);
    await screen.findByText("No notes in review yet.");
    // The notice brings back the same schedule.
    act(() => notice.mock.lastCall?.[0].action.run());
    await waitFor(() => expect(saved("Ideas/ask.md")).toBeDefined());
  });

  it("tells when the file can’t be read, and keeps it", async () => {
    window.copperDesktop = {
      ...window.copperDesktop,
      invoke: async (command: string) => {
        calls(command);
        throw Object.assign(new Error("review.json is damaged"), {
          code: "invalid",
        });
      },
    } as unknown as typeof window.copperDesktop;
    const first = queryClient.getDefaultOptions();
    queryClient.setDefaultOptions({ queries: { retry: false } });
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("damaged");
    queryClient.setDefaultOptions(first);
    await toggleReview(queryClient, vaultId, "other.md");
    expect(notice.mock.lastCall?.[0].text).toMatch(/Couldn’t change/);
    expect(sent("save_review")).toHaveLength(0);
  });
});

describe("changes of the file", () => {
  it("are made on top of a newer file", async () => {
    put(note("other.md"));
    elsewhere = () => put(note("other.md"), note("Ideas/walk.md"));
    await changeVaultFile(queryClient, vaultId, "review", (data) =>
      answerReview(data, "other.md", "good", today),
    );
    expect(sent("save_review")).toHaveLength(2);
    expect(saved("Ideas/walk.md")?.days).toBe(4);
    expect(saved("other.md")?.days).toBe(10);
  });

  it("wait for each other", async () => {
    await Promise.all(
      ["a.md", "b.md", "c.md"].map((path) =>
        changeVaultFile(queryClient, vaultId, "review", (data) =>
          addToReview(data, path, today),
        ),
      ),
    );
    expect(disk.data?.notes).toHaveLength(3);
    expect(sent("save_review")).toHaveLength(3);
  });
});

describe("the question from AI", () => {
  it("is off at first", async () => {
    setAssistantReady(true);
    put(note("Ideas/ask.md"));
    show();
    await screen.findByRole("heading", { name: "Ask better" });
    await waitFor(() => expect(sent("read_file")).toHaveLength(1));
    expect(sent("assistant_run")).toHaveLength(0);
    expect(screen.getByText("What do you remember about it?")).toBeVisible();
  });

  it("shows under the title, and names the note it comes from", async () => {
    settings.reviewQuestions = true;
    setAssistantReady(true);
    put(note("Ideas/ask.md"));
    show();
    expect(await screen.findByText("Why ask?")).toBeVisible();
    expect(sent("assistant_run")).toHaveLength(1);
    expect(sent("assistant_run")[0]?.[1]).toMatchObject({
      origin: ["Ideas/ask.md"],
      task: "question",
      sources: [
        { title: "Ask better", path: "Ideas/ask.md", text: "Ask well." },
      ],
    });
  });

  it("does not hold up the review while it runs, and stops then", async () => {
    settings.reviewQuestions = true;
    setAssistantReady(true);
    assistant = () => new Promise(() => undefined);
    put(note("Ideas/ask.md"));
    show();
    await screen.findByText("Asking AI for a question…");
    fireEvent.click(screen.getByRole("button", { name: "Show the note" }));
    expect(screen.getByText("Reader of Ideas/ask.md")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Good/ }));
    await screen.findByRole("heading", { name: "Done for today" });
    expect(sent("assistant_cancel").length).toBeGreaterThan(0);
  });

  it("leaves the title when the note is kept from AI or the request fails", async () => {
    settings.reviewQuestions = true;
    setAssistantReady(true);
    assistant = async () => {
      throw Object.assign(new Error("kept from AI"), {
        code: "assistant_input",
      });
    };
    put(note("Ideas/ask.md"));
    show();
    await waitFor(() => expect(sent("assistant_run")).toHaveLength(1));
    expect(
      await screen.findByText("What do you remember about it?"),
    ).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(notice).not.toHaveBeenCalled();
  });

  it("waits for a click when requests are shown first", async () => {
    Object.assign(settings, { reviewQuestions: true, previewRequests: true });
    setAssistantReady(true);
    put(note("Ideas/ask.md"));
    show();
    const ask = await screen.findByRole("button", {
      name: "Ask AI for a question",
    });
    expect(sent("assistant_run")).toHaveLength(0);
    fireEvent.click(ask);
    expect(await screen.findByText("Why ask?")).toBeVisible();
  });

  it("is one plain line", () => {
    expect(questionOf("\n> **What** is `it`?\n\nBecause")).toBe("What is it?");
    expect(questionOf("")).toBe("");
  });
});
