import { act, render, screen, waitFor } from "@testing-library/react";
import type { NodeProps } from "@xyflow/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BoardNode } from "@/features/boards/board-flow";
import { BoardActionsContext, FileCard } from "@/features/boards/board-nodes";

const mocks = vi.hoisted(() => ({
  files: new Map<string, string>(),
  changed: (_event: { type: string; path: string }) => {},
}));
vi.mock("@/features/editor/load-vault-image", () => ({
  loadVaultImage: async (_vaultId: string, path: string) => {
    const url = mocks.files.get(path);
    if (!url) throw new Error("missing");
    return { url, mimeType: "image/png" };
  },
}));
vi.mock("@/lib/copper/events", () => ({
  subscribeToVaultFs: (handler: typeof mocks.changed) => {
    mocks.changed = handler;
    return () => {};
  },
}));
vi.mock("@xyflow/react", async (original) => ({
  ...(await original<typeof import("@xyflow/react")>()),
  Handle: () => null,
  NodeResizer: () => null,
}));

const revoke = URL.revokeObjectURL;
beforeEach(() => {
  mocks.files.clear();
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  URL.revokeObjectURL = revoke;
});

const card = (file: string) => {
  const node = {
    id: "a",
    selected: false,
    data: {
      card: { id: "a", type: "file", file, x: 0, y: 0, width: 9, height: 9 },
    },
  } as unknown as NodeProps<BoardNode>;
  const actions = {
    vaultId: "v",
    openFile: () => {},
  } as unknown as ComponentProps<typeof BoardActionsContext.Provider>["value"];
  return (
    <BoardActionsContext.Provider value={actions}>
      <FileCard {...node} />
    </BoardActionsContext.Provider>
  );
};
const source = () => screen.queryByRole("img")?.getAttribute("src");

it("shows an image again when it comes back, changes or goes away", async () => {
  render(card("map.png"));
  await screen.findByText("Image not found");
  const change = (type: string, url?: string) => {
    if (url) mocks.files.set("map.png", url);
    else mocks.files.delete("map.png");
    act(() => mocks.changed({ type, path: "map.png" }));
  };
  change("created", "blob:1");
  await waitFor(() => expect(source()).toBe("blob:1"));
  expect(screen.queryByText("Image not found")).toBeNull();
  change("modified", "blob:2");
  await waitFor(() => expect(source()).toBe("blob:2"));
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:1");
  change("removed");
  await screen.findByText("Image not found");
});

it("shows the image of a new path after the old one was missing", async () => {
  const { rerender } = render(card("old.png"));
  await screen.findByText("Image not found");
  mocks.files.set("new.png", "blob:3");
  rerender(card("new.png"));
  await waitFor(() => expect(source()).toBe("blob:3"));
});
