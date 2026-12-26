import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NoticeBar } from "@/components/shell/notice";
import {
  showUnusedImages,
  UnusedImagesDialog,
} from "@/features/unused-images/unused-images-dialog";
import { fileSize } from "../../../shared/file-size";

const files = vi.hoisted(() => ({
  unusedImages: vi.fn(),
  trashUnusedImages: vi.fn(),
}));
vi.mock("@/lib/copper", () => ({ copper: { files } }));
vi.mock("@/lib/copper/events", () => ({
  flushOpenDocuments: async () => undefined,
}));
vi.mock("@/features/editor/use-vault-image", () => ({
  useVaultImage: () => ({ url: undefined, failed: false }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  files.unusedImages.mockResolvedValue([
    { path: "assets/a.png", size: 1_200_000 },
    { path: "assets/b.png", size: 900 },
  ]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UnusedImagesDialog vaultId="v" />
      <NoticeBar />
    </QueryClientProvider>,
  );
  act(() => showUnusedImages());
});

describe("unused images", () => {
  it("writes sizes for people", () => {
    expect([900, 1500, 45_300, 2_000_000].map(fileSize)).toEqual([
      "900 B",
      "1.5 KB",
      "45 KB",
      "2.0 MB",
    ]);
  });
  it("asks before it moves the chosen images", async () => {
    const user = userEvent.setup();
    files.trashUnusedImages.mockResolvedValue({
      trashed: [],
      kept: ["assets/a.png"],
    });
    await user.click(await screen.findByRole("checkbox", { name: /b\.png/ }));
    expect(screen.getByText("1 image chosen, 1.2 MB")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Move to Trash…" }));
    expect(files.trashUnusedImages).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Move to Trash" }));
    expect(files.trashUnusedImages).toHaveBeenCalledWith("v", ["assets/a.png"]);
    expect(
      await screen.findByText(/1 image is in use now and stayed/),
    ).toBeInTheDocument();
  });
});
