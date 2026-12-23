import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CopperEditor } from "./copper-editor";

const mocks = vi.hoisted(() => ({
  files: new Set<string>(),
  readBinary: vi.fn(),
}));
vi.mock("@/features/settings/settings-provider", () => ({
  useSettings: () => ({ wrapping: true, attachmentFolder: "attachments" }),
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      read: async (_vault: string, path: string) => [
        [
          "Intro",
          "",
          "![icon](icon.png)",
          "",
          "![drop](attachments/drop.png)",
          "",
          "![percent](100%25.png)",
          "",
        ].join("\n"),
        { path, hash: "h", size: 1, mtimeNs: 1 },
      ],
      binaryMetadata: async (_vault: string, path: string) => {
        if (!mocks.files.has(path)) throw new Error(`missing ${path}`);
        return { mimeType: "image/png", size: 3 };
      },
      readBinary: (...args: [string, string]) => mocks.readBinary(...args),
    },
  },
}));

const vaultId = "note-images";

beforeEach(() => {
  mocks.files = new Set([
    "Inbox/icon.png",
    "attachments/drop.png",
    "Inbox/100%.png",
  ]);
  mocks.readBinary.mockReset().mockImplementation(async (_v, path: string) => {
    if (!mocks.files.has(path)) throw new Error(`missing ${path}`);
    return new Uint8Array([1, 2, 3]);
  });
  URL.createObjectURL = vi.fn((blob: Blob) => `blob:${blob.size}`);
  URL.revokeObjectURL = vi.fn();
});

afterEach(cleanup);

it("shows images from the note's folder, the Vault root and with encoded names", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { container } = render(
    <QueryClientProvider client={client}>
      <CopperEditor vaultId={vaultId} path="Inbox/a.md" />
    </QueryClientProvider>,
  );
  await waitFor(() =>
    expect(
      [...container.querySelectorAll("img.cm-copper-image")].map(
        (image) => (image as HTMLImageElement).alt,
      ),
    ).toEqual(["icon", "drop", "percent"]),
  );
  expect(container.textContent).not.toContain("Image unavailable");
  const loaded = mocks.readBinary.mock.calls.map(([, path]) => path);
  expect(loaded).toContain("Inbox/icon.png");
  expect(loaded).toContain("attachments/drop.png");
  expect(loaded).toContain("Inbox/100%.png");
  client.clear();
});
