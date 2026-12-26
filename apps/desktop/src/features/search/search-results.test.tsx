import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { plainSnippet } from "@/features/search/plain-snippet";
import { SearchResults } from "@/features/search/search-results";
import { parseTodo } from "../../../shared/note-todos";

const list = vi.hoisted(() => vi.fn(async (): Promise<unknown[]> => []));
vi.mock("@/lib/copper", () => ({ copper: { noteTodos: { list } } }));

describe("SearchResults", () => {
  it("renders compact rows and opens a result without blocking", async () => {
    const onOpen = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SearchResults
          selectedPath="a.md"
          onOpen={onOpen}
          notes={[
            {
              path: "a.md",
              title: "Copper MVP",
              snippet: "A fast local-first editor",
              tags: ["product"],
              mtimeNs: 0,
            },
          ]}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText("Copper MVP")).toBeInTheDocument();
    expect(screen.getByText("A fast local-first editor")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Copper MVP"));
    expect(onOpen).toHaveBeenCalledWith("a.md");
  });

  it("shows the folder and how many to-dos are done", async () => {
    list.mockResolvedValue([
      { path: "Work/a.md", title: "A", ...parseTodo("- [x] one", 1) },
      { path: "Work/a.md", title: "A", ...parseTodo("- [ ] two", 2) },
    ]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SearchResults
          vaultId="v"
          onOpen={vi.fn()}
          notes={[
            {
              path: "Work/a.md",
              title: "A",
              snippet: "",
              tags: ["x", "y", "z"],
              mtimeNs: 0,
            },
          ]}
        />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole("img", { name: "1 of 2 to-dos done" }),
    ).toBeVisible();
    expect(screen.getAllByText("Work")).not.toHaveLength(0);
    expect(screen.getByText("+1")).toBeVisible();
  });

  it("reads a snippet as words", () => {
    expect(
      plainSnippet(
        "# My note\n\nSee [[Plan|the plan]] and [docs](https://a.b).\n- [ ] **Call** Sam [due:: 2026-12-31]\n> [!tip] Hint\n| a | b |\n| --- | --- |",
        "my-note",
      ),
    ).toBe("See the plan and docs. Call Sam Hint | a | b |");
    expect(plainSnippet("# Other\ntext", "My note")).toBe("Other text");
    expect(plainSnippet("# My note\r\n\r\nText\r\n", "My note")).toBe("Text");
  });
});
