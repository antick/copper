import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { openSearchPage, openVaultSearch } from "@/features/search/open-search";
import { requestApp } from "@/lib/app-requests";
import { NoteWindow } from "@/note-window/note-window";

const invoke = vi.hoisted(() => vi.fn(async () => null));
vi.mock("@/lib/copper/invoke", () => ({ copperInvoke: invoke }));
vi.mock("@/features/editor/copper-editor", () => ({
  CopperEditor: () => null,
}));

it("gives what it can't do to the main window", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <NoteWindow target={{ vaultId: "v", path: "a.md", float: true }} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  invoke.mockClear();
  openVaultSearch("tag:work");
  openSearchPage("has:todo");
  requestApp("new-note", { title: "Peas" });
  requestApp("open-note", { path: "b.md" });
  expect(invoke.mock.calls).toEqual([
    ["note_window", { action: "search", text: "tag:work" }],
    ["note_window", { action: "search", text: "has:todo" }],
    ["note_window", { action: "create", text: "Peas" }],
    ["note_window", { action: "main", path: "b.md" }],
  ]);
});
