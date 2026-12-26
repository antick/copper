import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { fileKeys } from "@/features/editor/file-keys";
import { useFileMutations } from "@/features/file-tree/mutations";
import { refreshAfterRename, vaultKeys } from "@/features/vault/queries";

const rename = vi.hoisted(() =>
  vi.fn(async () => ({ path: "Library/new.pdf", updated: [], failed: 0 })),
);
vi.mock("@/lib/copper", () => ({
  copper: {
    files: { rename },
    search: {
      removeIndexed: async () => undefined,
      indexFile: async () => undefined,
      indexVault: async () => undefined,
    },
  },
}));

const note = fileKeys.detail("v", "Library/paper.md");
const old = fileKeys.detail("v", "Library/old.pdf");
const companion = vaultKeys.libraryNote("v", "Library/old.pdf");
let client: QueryClient;
const stale = (key: readonly unknown[]) =>
  client.getQueryState(key)?.isInvalidated;

beforeEach(() => {
  client = new QueryClient();
  for (const key of [note, old, companion]) client.setQueryData(key, "x");
});

it("reads open files again after a rename, except the old path", async () => {
  await refreshAfterRename(client, "v", "Library/old.pdf");
  expect([note, companion, old].map(stale)).toEqual([true, true, false]);
  client.setQueryData(note, "x");
  await refreshAfterRename(client, "v", "Library");
  expect(stale(note)).toBe(false);
});

it("does so for a rename in the file tree", async () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useFileMutations("v"), { wrapper });
  await act(() =>
    result.current.rename.mutateAsync({
      from: "Library/old.pdf",
      review: "current",
      to: "Library/new.pdf",
      kind: "file",
      fileKind: "pdf",
    }),
  );
  await waitFor(() => expect(stale(note)).toBe(true));
});
