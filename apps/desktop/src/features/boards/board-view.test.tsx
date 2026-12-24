import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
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
import { BoardView } from "@/features/boards/board-view";
import { flushOpenDocuments } from "@/lib/copper/events";

type FlowProps = ReactFlowProps<BoardNode, BoardEdge>;
const mocks = vi.hoisted(() => ({
  flow: { current: undefined as unknown },
  read: vi.fn(),
  save: vi.fn(),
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
            <Card
              key={node.id}
              {...({ ...node, selected: false } as unknown as NodeProps)}
            />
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
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      read: mocks.read,
      save: mocks.save,
      tree: async () => ({
        name: "",
        path: "",
        kind: "directory",
        children: [],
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
  const group = () => {
    const node = flow().nodes?.find((item) => item.id === "g");
    if (!node) throw new Error("no group");
    return node;
  };
  const event = {} as Parameters<NonNullable<FlowProps["onNodeDrag"]>>[0];
  act(() => flow().onNodeDragStart?.(event, group(), [group()]));
  const position = { x: 40, y: 10 };
  change({ type: "position", id: "g", position, dragging: true });
  act(() => flow().onNodeDrag?.(event, group(), [group()]));
  change({ type: "position", id: "g", position, dragging: false });
  act(() => flow().onNodeDragStop?.(event, group(), [group()]));
  expect(at("in")).toEqual({ x: 60, y: 30 });
  expect(at("out")).toEqual({ x: 500, y: 20 });

  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect([at("g"), at("in")]).toEqual([
    { x: 0, y: 0 },
    { x: 20, y: 20 },
  ]);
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
