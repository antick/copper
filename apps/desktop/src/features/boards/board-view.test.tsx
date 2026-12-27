import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  type NodeChange,
  NodeChangeset,
  type NodeProps,
  type ReactFlowProps,
} from "@xyflow/react";
import { beforeEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { BoardEdge, BoardNode } from "@/features/boards/board-flow";
import { requestBoardItem } from "@/features/boards/board-item-requests";
import { BoardView } from "@/features/boards/board-view";
import { flushOpenDocuments } from "@/lib/copper/events";

type FlowProps = ReactFlowProps<BoardNode, BoardEdge>;
const mocks = vi.hoisted(() => ({
  flow: { current: undefined as unknown },
  read: vi.fn(),
  save: vi.fn(),
  locks: [] as string[],
  hidden: ["Private"],
}));
// jsdom has no layout, so the canvas is replaced and its callbacks are called
// the way React Flow calls them.
vi.mock("@xyflow/react", async (original) => ({
  ...(await original<typeof import("@xyflow/react")>()),
  ReactFlow: (props: FlowProps) => {
    mocks.flow.current = props;
    return (
      <div>
        {props.nodes?.map((node) => {
          const Card = props.nodeTypes?.[node.type ?? ""];
          return Card ? (
            <div
              key={node.id}
              className="react-flow__node"
              data-id={node.id}
              data-testid={node.id}
              tabIndex={-1}
            >
              <Card
                {...({ ...node, selected: false } as unknown as NodeProps)}
              />
            </div>
          ) : null;
        })}
        {props.children}
      </div>
    );
  },
  Handle: () => null,
  NodeResizer: () => null,
  Background: () => null,
  Controls: () => null,
  MiniMap: () => null,
  ViewportPortal: () => null,
}));
vi.mock("@/features/settings/settings-provider", async (original) => {
  const { defaultSettings } = await import("@/lib/copper/settings");
  return {
    ...(await original<object>()),
    useSettings: () => ({ ...defaultSettings, hiddenFolders: mocks.hidden }),
  };
});
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      locks: async () => mocks.locks,
      read: mocks.read,
      save: mocks.save,
      tree: async () => ({
        name: "",
        path: "",
        kind: "directory",
        children: ["Trips", "Private"].map((name) => ({
          name,
          path: name,
          kind: "directory",
          children: [
            {
              name: `${name}.md`,
              path: `${name}/${name}.md`,
              kind: "file",
              fileKind: "markdown",
            },
          ],
        })),
      }),
    },
  },
}));

const card = (id: string, x: number, y: number) => ({
  id,
  type: "text",
  text: id,
  x,
  y,
  width: 100,
  height: 50,
});
const board = {
  nodes: [
    { id: "g", type: "group", x: 0, y: 0, width: 300, height: 200 },
    card("in", 20, 20),
    card("out", 500, 20),
  ],
  edges: [{ id: "e", fromNode: "in", toNode: "out" }],
  other: "kept",
};
const revision = (hash: string) => ({ path: "b", size: 1, mtimeNs: 1, hash });

const flow = () => mocks.flow.current as FlowProps;
const change = (...changes: NodeChange<BoardNode>[]) =>
  act(() => flow().onNodesChange?.(new NodeChangeset(changes)));
const at = (id: string) =>
  flow().nodes?.find((node) => node.id === id)?.position;
const ids = () => flow().nodes?.map((node) => node.id);
const saved = () => JSON.parse(mocks.save.mock.lastCall?.[2] ?? "null");

async function setup() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <BoardView vaultId="v" path="b.canvas" />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole("button", { name: "Undo" });
  return userEvent.setup();
}

beforeEach(() => {
  localStorage.clear();
  mocks.locks = [];
  mocks.read
    .mockReset()
    .mockResolvedValue([JSON.stringify(board), revision("h1")]);
  mocks.save.mockReset().mockResolvedValue(revision("h2"));
});

it("undoes and redoes a deleted card with its arrow, and saves the result", async () => {
  const user = await setup();
  const undo = screen.getByRole("button", { name: "Undo" });
  const redo = screen.getByRole("button", { name: "Redo" });
  expect(undo).toBeDisabled();
  change({ type: "select", id: "in", selected: true });
  expect(undo).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Delete selected" }));
  expect(ids()).toEqual(["g", "out"]);
  expect(flow().edges).toEqual([]);

  await user.click(undo);
  expect(ids()).toEqual(["g", "in", "out"]);
  expect(flow().edges).toHaveLength(1);
  expect(undo).toBeDisabled();
  await user.click(redo);
  expect(ids()).toEqual(["g", "out"]);
  expect(redo).toBeDisabled();

  await waitFor(() => expect(mocks.save).toHaveBeenCalled(), { timeout: 2000 });
  expect(saved()).toMatchObject({ other: "kept", edges: [] });
  expect(saved().nodes).toHaveLength(2);
});

it("saves what was erased when the system takes the pointer away", async () => {
  mocks.read.mockResolvedValue([
    JSON.stringify({
      ...board,
      copperStrokes: [{ id: "s", size: 4, points: [[0, 0, 0.5]] }],
    }),
    revision("h1"),
  ]);
  Element.prototype.setPointerCapture ??= () => {};
  const user = await setup();
  const undo = screen.getByRole("button", { name: "Undo" });
  await user.click(screen.getByRole("button", { name: "Eraser" }));
  const layer = document.querySelector(".copper-board-ink-eraser") as Element;
  fireEvent.pointerCancel(layer);
  expect(undo).toBeDisabled();
  // jsdom has no PointerEvent, and its stand-in loses the button.
  fireEvent(layer, new MouseEvent("pointerdown", { bubbles: true }));
  fireEvent.pointerCancel(layer);
  expect(undo).toBeEnabled();
  await waitFor(() => expect(mocks.save).toHaveBeenCalled(), { timeout: 2000 });
  expect(saved().copperStrokes ?? []).toEqual([]);
});

it("drops redo after a new change", async () => {
  const user = await setup();
  await user.click(screen.getByRole("button", { name: "Sticky note" }));
  await user.click(screen.getByRole("button", { name: "Undo" }));
  await user.click(screen.getByRole("button", { name: "Text card" }));
  expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
  expect(ids()).toHaveLength(4);
});

it("moves the cards inside a group with it, as one undo step", async () => {
  const user = await setup();
  const undo = screen.getByRole("button", { name: "Undo" });
  const move = (x: number, y: number, dragging: boolean) =>
    change({ type: "position", id: "g", position: { x, y }, dragging });
  move(20, 5, true);
  move(40, 10, true);
  expect(at("in")).toEqual({ x: 60, y: 30 });
  expect(undo).toBeDisabled();
  move(40, 10, false);
  expect(at("in")).toEqual({ x: 60, y: 30 });
  expect(at("out")).toEqual({ x: 500, y: 20 });
  // An arrow key is a single finished move.
  move(45, 10, false);
  expect(at("in")).toEqual({ x: 65, y: 30 });

  await user.click(undo);
  await user.click(undo);
  expect([at("g"), at("in")]).toEqual([
    { x: 0, y: 0 },
    { x: 20, y: 20 },
  ]);
  expect(undo).toBeDisabled();
});

it("moves a selected card in a group once, and none on a resize", async () => {
  await setup();
  change(
    { type: "position", id: "g", position: { x: 5, y: 0 }, dragging: false },
    { type: "position", id: "in", position: { x: 25, y: 20 }, dragging: false },
  );
  expect(at("in")).toEqual({ x: 25, y: 20 });
  change({ type: "position", id: "g", position: { x: -50, y: 0 } });
  expect(at("in")).toEqual({ x: 25, y: 20 });
});

it("undoes a card deleted with the keyboard together with its arrow", async () => {
  const user = await setup();
  const { nodes = [], edges = [] } = flow();
  const deleted = nodes.filter((node) => node.id === "in");
  await act(async () => {
    // React Flow removes nothing itself; the board does.
    expect(await flow().onBeforeDelete?.({ nodes: deleted, edges })).toBe(
      false,
    );
  });
  expect(ids()).toEqual(["g", "out"]);
  expect(flow().edges).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(ids()).toEqual(["g", "in", "out"]);
  expect(flow().edges).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
});

it("saves card text while it is typed, as one undo step", async () => {
  const user = await setup();
  await user.dblClick(screen.getByText("in"));
  const field = screen.getByLabelText("Card text");
  await user.clear(field);
  await user.type(field, "Long text");
  await act(() => flushOpenDocuments("v"));
  const text = () =>
    saved().nodes.find((node: { id: string }) => node.id === "in").text;
  expect(text()).toBe("Long text");
  // Still open, and saving did not interrupt the edit.
  await user.type(field, "!");
  expect(field).toHaveValue("Long text!");
  expect(field).toHaveFocus();

  await user.click(screen.getByRole("button", { name: "Undo" }));
  await act(() => flushOpenDocuments("v"));
  expect(text()).toBe("in");
  expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
});

it("restores a group label on Escape, on disk too", async () => {
  const user = await setup();
  await user.dblClick(screen.getByText("Group"));
  await user.type(screen.getByLabelText("Group label"), "Plan");
  await act(() => flushOpenDocuments("v"));
  expect(saved().nodes[0].label).toBe("Plan");
  await user.keyboard("{Escape}");
  await act(() => flushOpenDocuments("v"));
  expect(saved().nodes[0]).not.toHaveProperty("label");
  expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
});

it("writes on a card with Enter and returns the focus to it", async () => {
  const user = await setup();
  screen.getByTestId("in").focus();
  await user.keyboard("{Enter}");
  const field = screen.getByLabelText("Card text");
  expect(field).toHaveFocus();
  expect(field).toHaveValue("in");
  await user.keyboard("!{Escape}");
  expect(screen.getByTestId("in")).toHaveFocus();
  expect(screen.getByText("in")).toBeInTheDocument();
  await user.keyboard("{Enter}");
  await user.type(screen.getByLabelText("Card text"), "!");
  await user.keyboard("{Control>}{Enter}{/Control}");
  expect(screen.getByTestId("in")).toHaveFocus();
  expect(screen.getByText("in!")).toBeInTheDocument();

  screen.getByTestId("g").focus();
  await user.keyboard("{Enter}Plan{Enter}");
  expect(screen.getByText("Plan")).toBeInTheDocument();
  expect(screen.queryByLabelText("Group label")).not.toBeInTheDocument();
});

it("starts writing on a new card, but not again after undo and redo", async () => {
  const user = await setup();
  await user.click(screen.getByRole("button", { name: "Text card" }));
  expect(screen.getByLabelText("Card text")).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "Undo" }));
  await user.click(screen.getByRole("button", { name: "Redo" }));
  expect(screen.queryByLabelText("Card text")).not.toBeInTheDocument();
});

it("follows a link in a card with Enter instead of opening the card", async () => {
  mocks.read.mockResolvedValueOnce([
    JSON.stringify({
      nodes: [{ ...card("in", 0, 0), text: "[Plan](plan.md)" }],
      edges: [],
    }),
    revision("1"),
  ]);
  const user = await setup();
  const opened = vi.fn();
  screen.getByRole("link", { name: "Plan" }).addEventListener("click", opened);
  screen.getByRole("link", { name: "Plan" }).focus();
  await user.keyboard("{Enter}");
  expect(opened).toHaveBeenCalledTimes(1);
  expect(screen.queryByLabelText("Card text")).not.toBeInTheDocument();
});

it("ignores undo and redo keys while a conflict pauses editing", async () => {
  mocks.save.mockRejectedValue(
    Object.assign(new Error("changed"), { code: "conflict" }),
  );
  const user = await setup();
  await user.click(screen.getByRole("button", { name: "Sticky note" }));
  await user.click(screen.getByRole("button", { name: "Text card" }));
  await user.click(screen.getByRole("button", { name: "Undo" }));
  const before = ids();
  const keep = await screen.findByRole(
    "button",
    { name: "Keep my board" },
    { timeout: 2000 },
  );
  act(() => screen.getByTestId("out").focus());
  for (const keys of ["z", "{Shift>}z{/Shift}", "y"])
    await user.keyboard(`{Control>}${keys}{/Control}`);
  expect(ids()).toEqual(before);

  mocks.save.mockRejectedValueOnce(new Error("Disk full"));
  await user.click(keep);
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("Disk full"),
  );
  mocks.save.mockResolvedValue(revision("h3"));
  await user.click(screen.getByRole("button", { name: "Keep my board" }));
  await waitFor(() => expect(saved().nodes).toHaveLength(before?.length ?? 0));
  act(() => screen.getByTestId("out").focus());
  await user.keyboard("{Control>}z{/Control}");
  expect(ids()).toHaveLength((before?.length ?? 0) - 1);
});

it("offers no files from hidden folders", async () => {
  const user = await setup();
  await user.click(
    screen.getByRole("button", { name: "Add a file from the Vault" }),
  );
  const files = await screen.findByRole("list", { name: "Files" });
  await waitFor(() => expect(files).toHaveTextContent("Trips"));
  expect(files).not.toHaveTextContent("Private");
});

const frame = () => document.querySelector(".copper-board") as HTMLElement;
function clipboard(type: "copy" | "cut" | "paste", text = "") {
  const data = new Map([["text/plain", text]]);
  const event = Object.assign(
    new Event(type, { bubbles: true, cancelable: true }),
    {
      clipboardData: {
        getData: (key: string) => data.get(key) ?? "",
        setData: (key: string, value: string) => data.set(key, value),
      },
    },
  );
  act(() => {
    frame().dispatchEvent(event);
  });
  return data.get("text/plain") ?? "";
}

it("pastes copied cards with their arrow as one undo step", async () => {
  const user = await setup();
  change(
    { type: "select", id: "in", selected: true },
    { type: "select", id: "out", selected: true },
  );
  const text = clipboard("copy");
  clipboard("paste", text);
  expect(ids()).toHaveLength(5);
  expect(flow().edges).toHaveLength(2);
  const [, copy] = flow().edges ?? [];
  expect(ids()?.slice(3)).toEqual([copy.source, copy.target]);
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(ids()).toEqual(["g", "in", "out"]);
  clipboard("paste", "Call the hotel");
  expect(flow().nodes?.at(-1)?.data.card).toMatchObject({
    type: "text",
    text: "Call the hotel",
  });
  change({ type: "select", id: "g", selected: true });
  // A group takes its cards with it.
  clipboard("cut");
  expect(ids()).toEqual(["out"]);
});

it("adds a child with Tab and a sibling with Shift and Enter", async () => {
  await setup();
  change({ type: "select", id: "out", selected: true });
  fireEvent.keyDown(screen.getByTestId("out"), { key: "Tab" });
  const child = flow().nodes?.at(-1);
  expect(child?.selected).toBe(true);
  expect(flow().edges?.at(-1)).toMatchObject({
    source: "out",
    target: child?.id,
  });
  expect(
    screen.getByTestId(child?.id ?? "").querySelector("textarea"),
  ).not.toBeNull();
  const field = screen.getByLabelText("Card text");
  fireEvent.change(field, { target: { value: "First idea" } });
  fireEvent.keyDown(field, { key: "Escape" });
  expect(flow().nodes?.at(-1)?.data.card.text).toBe("First idea");
  fireEvent.keyDown(screen.getByTestId(child?.id ?? ""), {
    key: "Enter",
    shiftKey: true,
  });
  expect(flow().edges?.at(-1)).toMatchObject({
    source: "out",
    target: flow().nodes?.at(-1)?.id,
  });
  // The first undo takes the card and its arrow.
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(flow().nodes).toHaveLength(4);
  expect(flow().edges).toHaveLength(2);
  change({ type: "select", id: child?.id ?? "", selected: false });
  const tab = new KeyboardEvent("keydown", {
    key: "Tab",
    bubbles: true,
    cancelable: true,
  });
  frame().dispatchEvent(tab);
  expect(tab.defaultPrevented).toBe(false);
});

it("lines up a dragged card and keeps the choice to snap", async () => {
  const user = await setup();
  const drag = (x: number, y: number, dragging = true) =>
    change({ type: "position", id: "out", position: { x, y }, dragging });
  act(() => flow().onNodeDragStart?.({} as never, {} as never, []));
  drag(504, 23);
  // The other card is 20 below the top.
  expect(at("out")).toEqual({ x: 504, y: 20 });
  drag(504, 23, false);
  expect(at("out")).toEqual({ x: 504, y: 20 });
  const snap = screen.getByRole("button", {
    name: "Snap to the grid and other cards",
  });
  await user.click(snap);
  expect(flow().snapToGrid).toBe(false);
  drag(504, 23);
  expect(at("out")).toEqual({ x: 504, y: 23 });
  expect(localStorage.getItem("copper:board-snap")).toBe("off");
});

it("selects the card that a search result asks for", async () => {
  requestBoardItem("v", "b.canvas", "out");
  await setup();
  await waitFor(() =>
    expect(flow().nodes?.find(({ selected }) => selected)?.id).toBe("out"),
  );
});

it("leaves the keys of its menus and dialogs alone", async () => {
  const user = await setup();
  change({ type: "select", id: "out", selected: true });
  await user.click(screen.getByRole("button", { name: "Board as a picture" }));
  const item = await screen.findByRole("menuitem", { name: "Copy as picture" });
  fireEvent.keyDown(item, { key: "Tab" });
  fireEvent.paste(item, { clipboardData: { getData: () => "Text" } });
  await user.keyboard("{Escape}");
  await user.click(
    screen.getByRole("button", { name: "Add a file from the Vault" }),
  );
  const file = await screen.findByRole("button", { name: /Trips\.md/ });
  // False when the key was taken, which would keep the focus on the button.
  expect(fireEvent.keyDown(file, { key: "Tab" })).toBe(true);
  expect(ids()).toEqual(["g", "in", "out"]);
});

it("shows a locked board without any way to change it", async () => {
  mocks.locks = ["b.canvas"];
  await setup();
  expect(await screen.findByText("This board is locked.")).toBeVisible();
  expect(flow().nodesDraggable).toBe(false);
  expect(flow().nodesConnectable).toBe(false);
  expect(flow().deleteKeyCode).toBeNull();
  change({ type: "select", id: "in", selected: true });
  expect(
    screen.getByRole("button", { name: "Delete selected" }),
  ).toBeDisabled();
  expect(mocks.save).not.toHaveBeenCalled();
});
