import { act, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { JournalImage } from "@/features/journal/journal-image";

const mocks = vi.hoisted(() => ({
  files: new Map<string, string>(),
  listeners: new Set<(event: { type: string; path: string }) => void>(),
}));
vi.mock("@/features/editor/load-vault-image", () => ({
  loadVaultImage: async (_vaultId: string, path: string) => {
    const url = mocks.files.get(path);
    if (!url) throw new Error("missing");
    return { url, mimeType: "image/png" };
  },
}));
vi.mock("@/lib/copper/events", () => ({
  subscribeToVaultFs: (
    handler: (event: { type: string; path: string }) => void,
  ) => {
    mocks.listeners.add(handler);
    return () => mocks.listeners.delete(handler);
  },
}));

it("shows images once their files arrive, with one listener for all", async () => {
  URL.revokeObjectURL ??= () => {};
  const { unmount } = render(
    <>
      <JournalImage vaultId="v" target="Pics/a%20b.png" text="Map|200" />
      <JournalImage vaultId="v" target="./c.png" text="" />
    </>,
  );
  await screen.findByText("Map");
  await screen.findByText("Image unavailable");
  expect(mocks.listeners.size).toBe(1);
  const arrive = (path: string, read: string, url: string) => {
    mocks.files.set(read, url);
    act(() => {
      for (const listener of mocks.listeners)
        listener({ type: "created", path });
    });
  };
  arrive("Pics/a b.png", "Pics/a b.png", "blob:1");
  const image = await screen.findByRole("img", { name: "Map" });
  expect(image).toHaveAttribute("src", "blob:1");
  expect(image).toHaveStyle({ width: "200px" });
  expect(screen.getByText("Image unavailable")).toBeVisible();
  arrive("c.png", "./c.png", "blob:2");
  await waitFor(() =>
    expect(screen.queryByText("Image unavailable")).toBeNull(),
  );
  unmount();
  expect(mocks.listeners.size).toBe(0);
});
