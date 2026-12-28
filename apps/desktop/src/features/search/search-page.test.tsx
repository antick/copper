import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import {
  takePdfPage,
  takePdfWords,
} from "@/features/library/pdf-page-requests";
import { openSearchPage } from "@/features/search/open-search";
import { SearchPage } from "@/features/search/search-page";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/copper", () => ({
  copper: {
    files: { read },
    search: {
      findPassages: async () => ({
        hits: [
          {
            path: "Library/guide.pdf",
            title: "guide",
            kind: "pdf",
            snippet: "",
            tags: [],
            mtimeNs: 0,
            total: 1,
            passages: [
              {
                page: 8,
                text: "hidden by haze",
                from: 10,
                to: 14,
                match: "haze",
                column: 10,
              },
            ],
          },
        ],
      }),
    },
  },
}));

it("shows the pages of a PDF without reading it as text", async () => {
  openSearchPage("haze");
  const onOpen = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SearchPage vaultId="v" onOpen={onOpen} />
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Page 8" }));
  expect(screen.getByText("haze", { selector: "mark" })).toBeVisible();
  expect(read).not.toHaveBeenCalled();
  expect(onOpen).toHaveBeenCalledWith("Library/guide.pdf");
  expect(takePdfPage("v", "Library/guide.pdf")).toBe(8);
  expect(takePdfWords("v", "Library/guide.pdf")).toEqual(["haze"]);
});
