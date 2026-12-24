import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import {
  clearDocumentDraft,
  documentDraftKey,
} from "@/features/editor/document-drafts";
import { SketchView } from "@/features/sketch/sketch-view";
import { flushOpenDocuments } from "@/lib/copper/events";

const mocks = vi.hoisted(() => ({
  change: undefined as ((...args: unknown[]) => void) | undefined,
  openLink: undefined as ((...args: unknown[]) => void) | undefined,
  read: vi.fn(),
  save: vi.fn(),
}));
// Excalidraw needs a real canvas; the view only uses its change callback.
vi.mock("@excalidraw/excalidraw", async () => {
  const { useEffect } = await import("react");
  const Item = () => null;
  return {
    Excalidraw: (props: {
      initialData: { elements: unknown[] };
      onChange: (...args: unknown[]) => void;
      onLinkOpen: (...args: unknown[]) => void;
    }) => {
      mocks.change = props.onChange;
      mocks.openLink = props.onLinkOpen;
      // Excalidraw reports the scene once it has loaded.
      useEffect(() => props.onChange(props.initialData.elements, {}, {}), []);
      return <div>Canvas</div>;
    },
    MainMenu: Object.assign(Item, {
      DefaultItems: {
        SaveAsImage: Item,
        ChangeCanvasBackground: Item,
        ClearCanvas: Item,
        Help: Item,
      },
      Separator: Item,
    }),
    serializeAsJSON: (elements: unknown) =>
      JSON.stringify({ type: "excalidraw", version: 2, elements }),
  };
});
vi.mock("@/lib/copper", () => ({
  copper: { files: { read: mocks.read, save: mocks.save } },
}));

const revision = (hash: string) => ({ path: "s", size: 1, mtimeNs: 1, hash });
const drawn = (id: string) =>
  `${JSON.stringify({ type: "excalidraw", version: 2, elements: [{ id }] })}\n`;
const draw = (id: string) => act(() => mocks.change?.([{ id }], {}, {}));

async function setup() {
  const client = new QueryClient();
  const view = render(
    <QueryClientProvider client={client}>
      <SketchView vaultId="v" path="s.excalidraw" />
    </QueryClientProvider>,
  );
  await screen.findByText("Canvas");
  return { client, ...view };
}

beforeEach(() => {
  localStorage.clear();
  clearDocumentDraft(documentDraftKey("v", "s.excalidraw"));
  mocks.read.mockReset().mockResolvedValue([drawn("a"), revision("h1")]);
  mocks.save.mockReset().mockResolvedValue(revision("h2"));
});

it("saves the last of several changes, and nothing when only the view moved", async () => {
  await setup();
  draw("a");
  await new Promise((resolve) => setTimeout(resolve, 300));
  draw("b");
  draw("c");
  await waitFor(() => expect(mocks.save).toHaveBeenCalled(), { timeout: 2000 });
  expect(mocks.save.mock.calls).toEqual([
    ["v", "s.excalidraw", drawn("c"), "h1"],
  ]);
});

it("saves a stroke drawn just before a rename or close", async () => {
  const { unmount } = await setup();
  draw("b");
  await act(() => flushOpenDocuments("v"));
  expect(mocks.save).toHaveBeenLastCalledWith(
    "v",
    "s.excalidraw",
    drawn("b"),
    "h1",
  );
  draw("c");
  unmount();
  await waitFor(() =>
    expect(mocks.save).toHaveBeenLastCalledWith(
      "v",
      "s.excalidraw",
      drawn("c"),
      "h2",
    ),
  );
});

it("says why a sketch was not saved", async () => {
  mocks.save.mockRejectedValue(new Error("Disk full"));
  await setup();
  draw("b");
  await act(() => expect(flushOpenDocuments("v")).rejects.toThrow());
  expect(screen.getByRole("status")).toHaveTextContent("Disk full");
});

it("saves nothing when a sketch from another app is only opened", async () => {
  mocks.read.mockResolvedValue([
    JSON.stringify(
      { type: "excalidraw", source: "https://elsewhere", elements: [] },
      null,
      4,
    ),
    revision("h1"),
  ]);
  const { unmount } = await setup();
  await new Promise((resolve) => setTimeout(resolve, 300));
  unmount();
  await act(() => flushOpenDocuments("v"));
  expect(mocks.save).not.toHaveBeenCalled();
  expect(localStorage).toHaveLength(0);
});

it("opens a shape's link in the browser, once", async () => {
  const openExternal = vi.fn();
  window.copperDesktop = {
    openExternal,
  } as unknown as typeof window.copperDesktop;
  await setup();
  const open = (nativeEvent: Event) => {
    const event = new CustomEvent("excalidraw-link", {
      detail: { nativeEvent },
      cancelable: true,
    });
    mocks.openLink?.({ link: "https://a.test" }, event);
    // Otherwise Excalidraw opens a window, which Copper blocks.
    expect(event.defaultPrevented).toBe(true);
  };
  open(new Event("pointerup"));
  expect(openExternal.mock.calls).toEqual([["https://a.test"]]);
  // A click on the link's text, which the preload script handled.
  const click = new Event("click", { cancelable: true });
  click.preventDefault();
  open(click);
  expect(openExternal).toHaveBeenCalledTimes(1);
});

it("never replaces a change on disk that arrives during a stroke", async () => {
  const { client } = await setup();
  // Set delays, so a busy computer can't make this run out of time.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => void vi.useRealTimers());
  draw("mine");
  mocks.read.mockResolvedValue([drawn("theirs"), revision("h9")]);
  mocks.save.mockRejectedValue(
    Object.assign(new Error("changed"), { code: "conflict" }),
  );
  await act(() => client.invalidateQueries());
  await act(() => vi.advanceTimersByTimeAsync(1_000));
  expect(screen.getByText(/changed on disk/)).toBeInTheDocument();
  // Checked against the version the stroke was drawn on.
  expect(mocks.save).toHaveBeenCalledWith(
    "v",
    "s.excalidraw",
    drawn("mine"),
    "h1",
  );
});
