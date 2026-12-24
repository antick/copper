import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AssistantPanel } from "@/features/assistant/assistant-panel";
import {
  closeAssistant,
  openAssistant,
} from "@/features/assistant/assistant-store";
import { vaultKeys } from "@/features/vault/queries";
import type { AssistantEvent } from "../../../shared/assistant";

const mock = vi.hoisted(() => ({
  emit: (_event: unknown): void => undefined,
  run: vi.fn(),
  cancel: vi.fn(async () => null),
  read: vi.fn(async () => ["---\ntags: [old]\n---\nBody", { hash: "h" }]),
  save: vi.fn(async () => ({ hash: "h2" })),
  updateProperties: vi.fn(async () => ["", { hash: "h2" }]),
  createIssue: vi.fn(async () => ({ id: "COP-1" })),
}));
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
      tree: async () => ({
        name: "",
        path: "",
        kind: "directory",
        children: [
          { name: "Projects", path: "Projects", kind: "directory" },
          { name: "Archive", path: "Archive", kind: "directory" },
        ],
      }),
    },
    properties: {
      read: async () => ({ raw: "", body: "", values: { tags: ["old"] } }),
      update: mock.updateProperties,
    },
    library: {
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
const onMoveNote = vi.fn(async () => undefined);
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
});
