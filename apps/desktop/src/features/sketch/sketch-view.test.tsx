import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { SketchView } from "@/features/sketch/sketch-view";
import { flushOpenDocuments } from "@/lib/copper/events";

const mocks = vi.hoisted(() => ({
  change: undefined as ((...args: unknown[]) => void) | undefined,
  read: vi.fn(),
  save: vi.fn(),
}));
// Excalidraw needs a real canvas; the view only uses its change callback.
vi.mock("@excalidraw/excalidraw", () => {
  const Item = () => null;
  return {
    Excalidraw: (props: { onChange: (...args: unknown[]) => void }) => {
      mocks.change = props.onChange;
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
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <SketchView vaultId="v" path="s.excalidraw" />
    </QueryClientProvider>,
  );
  await screen.findByText("Canvas");
  return view;
}

beforeEach(() => {
  localStorage.clear();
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
