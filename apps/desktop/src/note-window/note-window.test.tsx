import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MARKS_SAVED } from "@/features/editor/passage-notes";
import { passageKey } from "@/features/editor/passage-review";
import { listenForMediaTime, playFrom } from "@/features/media/media-time";
import { openSearchPage, openVaultSearch } from "@/features/search/open-search";
import { SettingsProvider } from "@/features/settings/settings-provider";
import { requestApp } from "@/lib/app-requests";
import { isRecentCopperSave } from "@/lib/copper/events";
import { NoteWindow } from "@/note-window/note-window";

const invoke = vi.hoisted(() =>
  vi.fn(
    async (
      _command: string,
      _args?: Record<string, unknown>,
    ): Promise<unknown> => null,
  ),
);
vi.mock("@/lib/copper/invoke", () => ({ copperInvoke: invoke }));
vi.mock("@/features/editor/copper-editor", () => ({
  CopperEditor: ({ path }: { path: string }) => <p>Editor of {path}</p>,
}));

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <NoteWindow target={{ vaultId: "v", path: "a.md", float: true }} />
      </TooltipProvider>
    </QueryClientProvider>,
  );

it("saves its comments in the Vault", async () => {
  vi.useFakeTimers();
  show();
  expect(invoke).toHaveBeenCalledWith("load_note_marks", { vaultId: "v" });
  const key = passageKey("v", "a.md");
  localStorage.setItem(key, '[{"id":"1"}]');
  window.dispatchEvent(new CustomEvent(MARKS_SAVED, { detail: key }));
  await vi.advanceTimersByTimeAsync(1000);
  vi.useRealTimers();
  expect(invoke).toHaveBeenCalledWith("save_note_marks", {
    vaultId: "v",
    path: "a.md",
    marks: '{"passages":[{"id":"1"}],"cuts":[]}',
  });
});

it("follows the settings of the main window", async () => {
  const handlers = new Map<string, () => void>();
  window.copperDesktop = {
    on: (channel: string, handler: () => void) => {
      handlers.set(channel, handler);
      return () => handlers.delete(channel);
    },
  } as unknown as typeof window.copperDesktop;
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <SettingsProvider>Text</SettingsProvider>
    </QueryClientProvider>,
  );
  await screen.findByText("Text");
  invoke.mockClear();
  handlers.get("settings:changed")?.();
  await waitFor(() =>
    expect(invoke.mock.calls.map(([command]) => command)).toEqual([
      "load_settings",
    ]),
  );
  unmount();
  expect(handlers.size).toBe(0);
  window.copperDesktop = undefined;
});

it("goes with its note to another place", () => {
  let tell: (event: unknown) => void = () => undefined;
  window.copperDesktop = {
    on: (_channel: string, handler: typeof tell) => {
      tell = handler;
      return () => undefined;
    },
  } as unknown as typeof window.copperDesktop;
  const { unmount } = show();
  act(() => tell({ type: "renamed", from: "a.md", to: "Work/Plan.md" }));
  expect(screen.getByText("Editor of Work/Plan.md")).toBeVisible();
  expect(screen.getByText("Plan")).toBeVisible();
  // The report of the new file that follows is no change from outside.
  expect(isRecentCopperSave("v", "Work/Plan.md")).toBe(true);
  unmount();
  window.copperDesktop = undefined;
});

it("plays a recording in the main window from the time of a link", () => {
  show();
  invoke.mockClear();
  expect(playFrom("v", "Talk.webm", 750)).toBe(false);
  requestApp("open-note", { path: "Talk.webm" });
  expect(invoke.mock.calls).toEqual([
    ["note_window", { action: "main", path: "Talk.webm", seconds: 750 }],
  ]);
  // A player that shows here later stays quiet.
  const play = vi.fn();
  listenForMediaTime("v", "Talk.webm", play)();
  expect(play).not.toHaveBeenCalled();
});

it("gives what it can't do to the main window", () => {
  show();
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
