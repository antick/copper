import fs from "node:fs";
import { EditorView } from "@codemirror/view";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CutsPanel, requestCuts } from "@/features/editor/cuts-panel";
import { saveCuts } from "@/features/editor/note-marks";
import { openSearchPage } from "@/features/search/open-search";
import { PassageResults, searchRows } from "@/features/search/passage-results";
import { SearchPage } from "@/features/search/search-page";

const hit = {
  kind: "note" as const,
  path: "Plan.md",
  title: "Plan title",
  snippet: "",
  tags: [],
  mtimeNs: 0,
  total: 1,
  passages: [
    {
      line: 1,
      text: "Secret words",
      from: 0,
      to: 6,
      match: "Secret",
      column: 0,
    },
  ],
};
vi.mock("@/lib/copper", () => ({
  copper: {
    search: { findPassages: async () => ({ hits: [hit] }) },
    files: {
      read: async () => ["Secret words\n", { hash: "h" }],
      saveMarks: async () => undefined,
    },
  },
}));

let sheet: HTMLStyleElement;
beforeEach(() => {
  localStorage.clear();
  sheet = document.createElement("style");
  sheet.textContent = fs.readFileSync("src/styles/note-tools.css", "utf8");
  document.head.append(sheet);
});
afterEach(() => {
  sheet.remove();
  document.documentElement.removeAttribute("data-private");
});

/** Whether an element or one around it is blurred. */
function blurred(element: HTMLElement) {
  for (let at: HTMLElement | null = element; at; at = at.parentElement)
    if (getComputedStyle(at).filter.includes("blur")) return true;
  return false;
}
function expectPrivate(element: HTMLElement) {
  expect(blurred(element)).toBe(false);
  document.documentElement.setAttribute("data-private", "");
  expect(blurred(element)).toBe(true);
  document.documentElement.removeAttribute("data-private");
}

it("blurs the results of a search", async () => {
  openSearchPage("secret");
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <SearchPage vaultId="v" onOpen={vi.fn()} />
    </QueryClientProvider>,
  );
  expectPrivate(await screen.findByText("Secret words"));
  expectPrivate(screen.getByRole("button", { name: "Plan title" }));
  unmount();
});

it("blurs the rows of the search dialog", () => {
  render(
    <PassageResults
      rows={searchRows([hit], new Set())}
      cursor={0}
      onChoose={vi.fn()}
      onKeep={vi.fn()}
    />,
  );
  expectPrivate(screen.getByText("Secret"));
  expectPrivate(screen.getByText("Plan title"));
});

it("blurs cuts", async () => {
  saveCuts("v", "a.md", [{ id: "1", text: "Secret cut", when: 1 }]);
  const view = new EditorView();
  render(<CutsPanel view={view} vaultId="v" path="a.md" />);
  act(() => requestCuts());
  expectPrivate(screen.getByText("Secret cut"));
  view.destroy();
});
