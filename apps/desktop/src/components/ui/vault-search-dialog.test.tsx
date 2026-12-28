import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { VaultSearchDialog } from "@/components/ui/vault-search-dialog";
import { takeBoardItem } from "@/features/boards/board-item-requests";
import { takeNoteLine } from "@/features/editor/note-heading-requests";
import {
  takePdfPage,
  takePdfWords,
} from "@/features/library/pdf-page-requests";

const mocks = vi.hoisted(() => ({ passages: vi.fn(), leftOut: false }));
vi.mock("@/lib/copper", () => ({
  copper: {
    search: {
      findPassages: async (...search: unknown[]) => ({
        hits: await mocks.passages(...search),
        leftOut: mocks.leftOut,
      }),
      notes: async () => [],
    },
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

  it("loads more matches with any of the words when the user asked for that", async () => {
    const user = userEvent.setup();
    const answer = mocks.passages.getMockImplementation();
    mocks.passages.mockImplementation(async (...search) =>
      search[2].any ? answer?.(...search) : [],
    );
    await user.type(screen.getByRole("textbox"), "harbor frost");
    await user.click(
      await screen.findByRole("button", { name: "Match any word" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "22 more matches" }),
    );
    await waitFor(() =>
      expect(screen.getAllByText(/^Food · Line/)).toHaveLength(22),
    );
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

  it("shows PDFs with their pages and opens the page with its words", async () => {
    const page = (number: number, match = "harbor") => ({
      page: number,
      text: `The ${match} here`,
      from: 4,
      to: 4 + match.length,
      match,
      column: 4,
    });
    const pdf = {
      path: "Library/guide.pdf",
      title: "guide",
      snippet: "",
      tags: [],
      mtimeNs: 0,
      kind: "pdf",
      total: 2,
      passages: [page(8), page(17, "harbors")],
    };
    const note = { ...pdf, path: "Trip.md", title: "Trip", kind: "note" };
    mocks.passages.mockResolvedValue([
      { ...note, total: 1, passages: [passage(3)] },
      pdf,
    ]);
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox"), 'harbor "at sea" -fog');
    const second = await screen.findByRole("button", { name: /Page 17/ });
    expect(screen.getByRole("button", { name: /Page 8/ })).toBeVisible();
    await user.click(second);
    expect(onOpen).toHaveBeenLastCalledWith("Library/guide.pdf");
    expect(takePdfPage("v", "Library/guide.pdf")).toBe(17);
    expect(takePdfWords("v", "Library/guide.pdf")).toEqual([
      "harbor",
      "at sea",
      "harbors",
    ]);
    expect(takePdfWords("v", "Library/guide.pdf")).toBeUndefined();
    expect(screen.queryByText(/not all of them were/)).toBeNull();
    mocks.leftOut = true;
    await user.type(screen.getByRole("textbox"), " more");
    expect(await screen.findByText(/not all of them were/)).toBeVisible();
    mocks.leftOut = false;

    await user.click(screen.getByRole("button", { name: "PDFs 1" }));
    expect(screen.queryByText("Trip")).toBeNull();
    expect(screen.getByText("guide")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Boards/ })).toBeNull();
    // Another search can have no PDF, and then all results show.
    mocks.passages.mockResolvedValue([
      { ...note, total: 1, passages: [passage(3)] },
    ]);
    await user.type(screen.getByRole("textbox"), "x");
    expect(await screen.findByText("Trip")).toBeVisible();
  });
});
