import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { VaultSearchDialog } from "@/components/ui/vault-search-dialog";
import { takeBoardItem } from "@/features/boards/board-item-requests";
import { takeNoteLine } from "@/features/editor/note-heading-requests";

const mocks = vi.hoisted(() => ({ passages: vi.fn() }));
vi.mock("@/lib/copper", () => ({
  copper: {
    search: { passages: mocks.passages, notes: async () => [] },
    files: { tree: async () => undefined },
    noteTodos: { list: async () => [] },
  },
}));

const passage = (line: number, text = `The harbor ${line}`) => ({
  line,
  heading: "Food",
  text,
  from: 4,
  to: 10,
  match: "harbor",
  column: 4,
});
const onOpen = vi.fn();
const onOpenChange = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  const hits = [
    {
      path: "Trip.md",
      title: "Trip",
      snippet: "",
      tags: [],
      mtimeNs: 0,
      kind: "note",
      total: 25,
      passages: [3, 5, 8, 13, 21].map((line) => passage(line)),
    },
    {
      path: "Plan.canvas",
      title: "Plan",
      snippet: "",
      tags: [],
      mtimeNs: 0,
      kind: "board",
      total: 1,
      passages: [
        { ...passage(1), line: undefined, item: "n1", heading: "Card" },
      ],
    },
  ];
  const lines = [
    3,
    5,
    8,
    13,
    21,
    ...Array.from({ length: 17 }, (_, n) => n + 30),
  ];
  mocks.passages.mockImplementation(
    async (_vault: string, _query: string, { path }: { path?: string }) =>
      path
        ? [{ ...hits[0], passages: lines.map((line) => passage(line)) }]
        : hits,
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <VaultSearchDialog
          open
          onOpenChange={onOpenChange}
          vaultId="v"
          onOpen={onOpen}
          onPin={vi.fn()}
          onSaveSearch={vi.fn()}
        />
      </TooltipProvider>
    </QueryClientProvider>,
  );
});

describe("Vault search", () => {
  it("lists passages below their note and opens the chosen one", async () => {
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox"), "harbor");
    await screen.findByText("Trip");
    expect(screen.getAllByText(/^Food · Line/)).toHaveLength(3);
    expect(screen.getByText("Card")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "22 more matches" }));
    await waitFor(() =>
      expect(screen.getAllByText(/^Food · Line/)).toHaveLength(22),
    );
    expect(mocks.passages).toHaveBeenLastCalledWith("v", "harbor", {
      path: "Trip.md",
    });
    screen.getByRole("textbox").focus();
    // The count was the fifth row, and a passage took its place.
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onOpen).toHaveBeenCalledWith("Trip.md");
    expect(takeNoteLine("v", "Trip.md")).toMatchObject({
      line: 21,
      raw: "harbor",
      column: 4,
      partial: true,
    });
    // What is still left out can be seen in the note.
    await user.click(
      screen.getByRole("button", { name: "3 more matches in this note" }),
    );
    expect(onOpen).toHaveBeenLastCalledWith("Trip.md");
    screen.getByRole("textbox").focus();
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(onOpen).toHaveBeenLastCalledWith("Plan.canvas");
    expect(takeBoardItem("v", "Plan.canvas")).toBe("n1");
  });

  it("sends exact options and shows what is wrong", async () => {
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox"), "har(");
    mocks.passages.mockRejectedValue(
      new Error("This expression is not valid: Unterminated group"),
    );
    await user.click(
      screen.getByRole("button", { name: "Regular expression" }),
    );
    await waitFor(() =>
      expect(mocks.passages).toHaveBeenLastCalledWith("v", "har(", {
        pattern: true,
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unterminated group",
    );
    // A list keeps only the words, so it can't be saved with options.
    expect(screen.queryByRole("button", { name: "Save as list" })).toBeNull();
  });
});
