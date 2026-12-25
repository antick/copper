import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AssistantPanel } from "@/features/assistant/assistant-panel";
import {
  closeAssistant,
  openAssistant,
  renameAssistantPath,
} from "@/features/assistant/assistant-store";
import { vaultKeys } from "@/features/vault/queries";
import type { AssistantEvent } from "../../../shared/assistant";

const mock = vi.hoisted(() => ({
  hidden: [] as string[],
  emit: (_event: unknown): void => undefined,
  run: vi.fn(),
  cancel: vi.fn(async () => null),
  read: vi.fn(async () => ["---\ntags: [old]\n---\nBody", { hash: "h" }]),
  save: vi.fn(async () => ({ hash: "h2" })),
  updateProperties: vi.fn(async () => ["", { hash: "h2" }]),
  createFile: vi.fn(async () => ""),
  createIssue: vi.fn(async () => ({ id: "COP-1" })),
}));
vi.mock("@/features/settings/settings-provider", async (original) => {
  const { defaultSettings } = await import("@/lib/copper/settings");
  return {
    ...(await original<object>()),
    useSettings: () => ({ ...defaultSettings, hiddenFolders: mock.hidden }),
  };
});
vi.mock("@/lib/copper", () => ({
  copper: {
    assistant: {
      state: async () => ({
        config: { provider: "chatgpt", models: { chatgpt: "gpt" } },
      }),
      run: mock.run,
      cancel: mock.cancel,
      subscribe: (handler: (event: unknown) => void) => {
        mock.emit = handler;
        return () => undefined;
      },
    },
    files: {
      read: mock.read,
      save: mock.save,
      createFile: mock.createFile,
      tree: async () => ({
        name: "",
        path: "",
        kind: "directory",
        children: [
          { name: "Projects", path: "Projects", kind: "directory" },
          {
            name: "Private",
            path: "Private",
            kind: "directory",
            children: [
              { name: "Health", path: "Private/Health", kind: "directory" },
            ],
          },
          { name: "Archive", path: "Archive", kind: "directory" },
        ],
      }),
    },
    properties: {
      read: async () => ({ raw: "", body: "", values: { tags: ["old"] } }),
      update: mock.updateProperties,
    },
    library: {
      findNote: async () => null,
      createNote: async () => ({
        pdfPath: "Library/paper.pdf",
        notePath: "Library/paper.md",
      }),
    },
    search: { indexFile: async () => undefined },
    tasks: { createIssue: mock.createIssue },
  },
}));

let queryClient: QueryClient;
// Like the app, which tells the panel about every rename.
const onMoveNote = vi.fn(async (from: string, to: string) =>
  renameAssistantPath(from, to),
);
function setup(target: Parameters<typeof openAssistant>[0]) {
  queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AssistantPanel
          vaultId="v"
          onOpenPath={vi.fn()}
          onMoveNote={onMoveNote}
          onOpenSettings={vi.fn()}
        />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  act(() => openAssistant(target));
  return userEvent.setup();
}
const answer = (text: string) => ({ text, model: "gpt", provider: "chatgpt" });

beforeEach(() => {
  vi.clearAllMocks();
  mock.hidden = ["Private"];
  act(() => closeAssistant());
});

describe("AssistantPanel", () => {
  it("keeps its answer while hidden and does not ask again", async () => {
    mock.run.mockResolvedValueOnce(answer("An answer"));
    const panel = (hidden: boolean) => (
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <AssistantPanel
            hidden={hidden}
            vaultId="v"
            onOpenPath={vi.fn()}
            onMoveNote={onMoveNote}
            onOpenSettings={vi.fn()}
          />
        </TooltipProvider>
      </QueryClientProvider>
    );
    const client = new QueryClient();
    const { rerender } = render(panel(false));
    act(() => openAssistant({ kind: "explain", path: "a.md", quote: "Q" }));
    await screen.findByText("An answer");
    rerender(panel(true));
    expect(
      screen.queryByRole("complementary", { name: "Assistant" }),
    ).not.toBeInTheDocument();
    rerender(panel(false));
    expect(
      screen.getByRole("complementary", { name: "Assistant" }),
    ).toHaveTextContent("An answer");
    expect(mock.run).toHaveBeenCalledTimes(1);
  });

  it("leaves the note alone on failure, and adds the summary on request", async () => {
    mock.run.mockRejectedValueOnce(
      Object.assign(new Error("Limit reached."), {
        code: "assistant_plan_limit",
      }),
    );
    const user = setup({ kind: "summary", path: "Notes/a.md" });
    await user.click(screen.getByLabelText("Key findings"));
    await user.click(screen.getByRole("button", { name: "Summarize" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Limit reached.",
    );
    expect(
      screen.getAllByRole("link", { name: "Manage usage" })[0],
    ).toHaveAttribute("href", "https://chatgpt.com/settings/usage");

    mock.run.mockResolvedValueOnce(answer("A point [1]."));
    await user.click(screen.getByRole("button", { name: "Try again" }));
    const add = await screen.findByRole("button", { name: "Add to note" });
    // Properties are not part of what is sent.
    expect(mock.run.mock.lastCall?.[0]).toMatchObject({
      template: "findings",
      sources: [{ path: "Notes/a.md", text: "Body" }],
    });
    expect(mock.save).not.toHaveBeenCalled();
    await user.click(add);
    await screen.findByText("Added to a.md");
    expect(mock.save).toHaveBeenCalledWith(
      "v",
      "Notes/a.md",
      "---\ntags: [old]\n---\nBody\n\n## Summary: Key findings\n\n*Written by AI (gpt).*\n\nA point.\n",
      "h",
    );
  });

  it("streams an explanation and ignores it after Cancel", async () => {
    let finish: (value: unknown) => void = () => undefined;
    mock.run.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const user = setup({ kind: "explain", path: "a.md", quote: "Quote" });
    await waitFor(() => expect(mock.run).toHaveBeenCalled());
    const requestId = mock.run.mock.lastCall?.[0].requestId;
    const say = (event: AssistantEvent) => act(() => mock.emit(event));
    say({ type: "text", requestId: "other", text: "Not mine" });
    say({ type: "text", requestId, text: "Partial" });
    expect(screen.getByText("Partial")).toBeInTheDocument();
    expect(screen.queryByText("Not mine")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mock.cancel).toHaveBeenCalledWith(requestId);
    await act(async () => finish(answer("Late")));
    expect(screen.queryByText("Late")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Insert into note" }),
    ).not.toBeInTheDocument();
  });

  it("tells an open PDF reader which note it wrote to", async () => {
    mock.run.mockResolvedValueOnce(answer("Plain words"));
    const user = setup({
      kind: "explain",
      path: "Library/paper.pdf",
      quote: "Quote",
      page: 2,
    });
    // The reader looked before there was a note.
    const key = vaultKeys.libraryNote("v", "Library/paper.pdf");
    queryClient.setQueryData(key, null);
    await user.click(
      await screen.findByRole("button", { name: "Insert into note" }),
    );
    await screen.findByText("Added to paper.md");
    expect(queryClient.getQueryData(key)).toBe("Library/paper.md");
  });

  it("applies only accepted suggestions, and follows a moved note", async () => {
    mock.run.mockResolvedValueOnce(
      answer(
        '{"tags":["new"],"folder":"Projects","steps":["Call Sam","Not this"]}',
      ),
    );
    const user = setup({ kind: "organize", path: "Notes/a.md" });
    await user.click(
      await screen.findByRole("button", { name: "Accept Projects" }),
    );
    expect(mock.run.mock.lastCall?.[0].folders).toEqual(["Projects"]);
    expect(onMoveNote).toHaveBeenCalledWith("Notes/a.md", "Projects/a.md");
    await waitFor(() => expect(screen.getByText("Added")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Accept #new" }));
    await waitFor(() =>
      expect(mock.updateProperties).toHaveBeenCalledWith("v", "Projects/a.md", {
        tags: ["old", "new"],
      }),
    );
    await user.click(screen.getByRole("button", { name: "Accept Call Sam" }));
    await waitFor(() => expect(mock.createIssue).toHaveBeenCalledTimes(1));
    expect(mock.createIssue).toHaveBeenCalledWith("v", {
      title: "Call Sam",
      body: "From [a.md](../../../Projects/a.md)",
    });
  });

  it("makes a board only when asked, and refuses an answer it can't read", async () => {
    mock.run.mockResolvedValueOnce(answer("Sorry, no."));
    const user = setup({ kind: "diagram", path: "Notes/a.md" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "could not be read",
    );
    mock.run.mockResolvedValueOnce(
      answer(
        '{"nodes":[{"id":"a","text":"Idea"},{"id":"b","text":"Plan"}],"edges":[{"from":"a","to":"b"}]}',
      ),
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("2 cards, 1 arrow")).toBeInTheDocument();
    expect(mock.createFile).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Create board" }));
    expect(await screen.findByText("Saved as a board.canvas")).toBeVisible();
    expect(mock.createFile).toHaveBeenCalledWith(
      "v",
      "Notes/a board.canvas",
      expect.stringContaining('"text": "Idea"'),
    );
  });

  it.each([
    [
      "Cancel",
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole("button", { name: "Cancel" })),
    ],
    ["closing", async () => act(() => closeAssistant())],
  ])(
    "sends nothing after %s while the note is being read",
    async (_name, stop) => {
      let finish: (value: [string, { hash: string }]) => void = () => undefined;
      mock.read.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      const user = setup({ kind: "summary", path: "Notes/a.md" });
      await user.click(screen.getByRole("button", { name: "Summarize" }));
      await waitFor(() => expect(mock.read).toHaveBeenCalled());
      await stop(user);
      await act(async () => finish(["Private", { hash: "h" }]));
      expect(mock.run).not.toHaveBeenCalled();
    },
  );

  it("suggests no folder for an archived note", async () => {
    mock.run.mockResolvedValueOnce(
      answer('{"tags":["new"],"folder":"Projects","steps":[]}'),
    );
    setup({ kind: "organize", path: "Archive/a.md" });
    await screen.findByRole("button", { name: "Accept #new" });
    expect(mock.run.mock.lastCall?.[0].folders).toEqual([]);
    expect(
      screen.queryByRole("button", { name: "Accept Projects" }),
    ).not.toBeInTheDocument();
  });

  it("tells the model no names of hidden folders", async () => {
    mock.hidden = ["Private/Health"];
    mock.run.mockResolvedValue(
      answer('{"tags":["new"],"folder":"Private/Health","steps":[]}'),
    );
    setup({ kind: "organize", path: "Notes/a.md" });
    await screen.findByRole("button", { name: "Accept #new" });
    expect(mock.run.mock.lastCall?.[0].folders).toEqual([
      "Projects",
      "Private",
    ]);
    expect(
      screen.queryByRole("button", { name: /Private/ }),
    ).not.toBeInTheDocument();
  });

  it("suggests again for a note that was moved", async () => {
    mock.run.mockResolvedValue(
      answer('{"tags":[],"folder":"Projects","steps":[]}'),
    );
    const user = setup({ kind: "organize", path: "Notes/a.md" });
    await user.click(
      await screen.findByRole("button", { name: "Accept Projects" }),
    );
    await screen.findByText("Added");
    expect(mock.run).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Suggest again" }));
    await waitFor(() => expect(mock.run).toHaveBeenCalledTimes(2));
    expect(mock.read).toHaveBeenLastCalledWith("v", "Projects/a.md");
  });

  it("adds an answer to a file whose folder was renamed, without asking again", async () => {
    mock.run.mockResolvedValueOnce(answer("A point [1]."));
    const user = setup({ kind: "summary", path: "Notes/a.md" });
    await user.click(screen.getByRole("button", { name: "Summarize" }));
    await screen.findByText("A point.");
    act(() => renameAssistantPath("Notes", "Work"));
    await user.click(screen.getByRole("button", { name: "Add to note" }));
    await screen.findByText("Added to a.md");
    expect(mock.save.mock.lastCall).toEqual([
      "v",
      "Work/a.md",
      expect.not.stringContaining("Sources:"),
      "h",
    ]);

    mock.run.mockResolvedValueOnce(answer("Plain words"));
    act(() =>
      openAssistant({ kind: "explain", path: "Work/a.md", quote: "Q" }),
    );
    await screen.findByText("Plain words");
    act(() => renameAssistantPath("Work/a.md", "Work/b.md"));
    await user.click(screen.getByRole("button", { name: "Insert into note" }));
    await screen.findByText("Added to b.md");
    expect(mock.run).toHaveBeenCalledTimes(2);
  });
});
