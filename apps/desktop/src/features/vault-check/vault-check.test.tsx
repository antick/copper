import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { NoticeBar } from "@/components/shell/notice";
import { TooltipProvider } from "@/components/ui/tooltip";
import { FactCardView } from "@/features/embeds/fact-card";
import { pageKey } from "@/features/library/clip-page-dialog";
import {
  VaultCheckDialog,
  VaultGreeting,
} from "@/features/vault-check/vault-check-dialog";
import { gettingStarted } from "@/features/welcome/getting-started";
import { findTodos } from "../../../shared/note-todos";

const answers: Record<string, unknown> = {};
const invoke = vi.fn(async (command: string) => answers[command] ?? null);
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  for (const name of Object.keys(answers)) delete answers[name];
  window.copperDesktop = {
    invoke,
    on: () => () => undefined,
  } as unknown as typeof window.copperDesktop;
});
const show = (content: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>{content}</TooltipProvider>
    </QueryClientProvider>,
  );

it("brings over only the settings that stay chosen", async () => {
  answers.check_vault = {
    notes: 2,
    others: 0,
    findings: [],
    settings: [
      { name: "vimKeys", label: "Vim keys", value: true, shown: "On" },
      { name: "dailyFolder", label: "Daily", value: "Days", shown: "Days" },
      { name: "textWidth", label: "Text width", value: 720, shown: "720" },
    ],
    favorites: ["a.md", "b.md"],
  };
  const onFavorites = vi.fn();
  show(
    <VaultCheckDialog
      vaultId="v"
      favorites={["b.md"]}
      onFavorites={onFavorites}
      onClose={vi.fn()}
    />,
  );
  await screen.findByText(/Everything works/);
  // The same value is here already.
  expect(screen.queryByRole("checkbox", { name: /Text width/ })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: /Vim keys/ }));
  fireEvent.click(screen.getByRole("button", { name: "Bring over" }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith("save_settings", {
      settings: expect.objectContaining({
        vimKeys: false,
        dailyFolder: "Days",
      }),
    }),
  );
  expect(onFavorites).toHaveBeenCalledWith(["a.md"]);
});

it("greets an empty Vault once", async () => {
  const greeting = (notes?: number) => (
    <>
      <VaultGreeting vaultId="v" notes={notes} />
      <NoticeBar />
    </>
  );
  const { rerender, unmount } = show(greeting(0));
  expect(await screen.findByText("This Vault has no notes yet.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss message" }));
  unmount();
  show(greeting(0));
  expect(screen.queryByText("This Vault has no notes yet.")).toBeNull();
  expect(rerender).toBeDefined();
});

it("has a tour that can be ticked off", () => {
  const tour = gettingStarted(false);
  expect(findTodos(tour).length).toBeGreaterThan(10);
  expect(tour).toContain("Ctrl+K");
  expect(gettingStarted(true)).toContain("⌘K");
});

it("knows a page again with other link endings", () => {
  const key = pageKey("https://www.example.com/a/?b=1&utm_source=mail#part");
  expect(key).toBe(pageKey("http://example.com/a?b=1"));
  expect(key).not.toBe(pageKey("https://example.com/a?b=2"));
  expect(pageKey("nothing")).toBe("");
});

it("shows the facts of another note", async () => {
  answers.read_properties = {
    raw: "",
    body: "",
    values: { born: 1815, met: "[[Charles|Charles B.]]" },
  };
  const onOpen = vi.fn();
  show(
    <FactCardView
      vaultId="v"
      path="Here.md"
      source="[[Ada]]"
      resolve={async (name) => (name === "Ada" ? "People/Ada.md" : null)}
      image={async () => ""}
      onOpen={onOpen}
    />,
  );
  expect(await screen.findByText("1815")).toBeVisible();
  expect(screen.getByText("Charles B.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Ada" }));
  expect(onOpen).toHaveBeenCalledWith("People/Ada.md");
});
