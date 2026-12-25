import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  DRAWING_SAVE_DELAY_MS,
  useDrawingFile,
} from "@/features/boards/use-drawing-file";
import {
  clearDocumentDraft,
  documentDraftKey,
  keepDocumentDraft,
  readDocumentDraft,
} from "@/features/editor/document-drafts";
import { fileKeys } from "@/features/editor/file-keys";
import { flushOpenDocuments } from "@/lib/copper/events";

const mocks = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      read: (...args: unknown[]) => mocks.read(...args),
      save: (...args: unknown[]) => mocks.save(...args),
    },
  },
}));

const revision = (hash: string) => ({
  path: "b.canvas",
  size: 1,
  mtimeNs: 1,
  hash,
});

const draftKey = documentDraftKey("v", "b.canvas");
const conflict = () =>
  Object.assign(new Error("changed"), { code: "conflict" });

beforeEach(() => {
  clearDocumentDraft(draftKey);
  mocks.read
    .mockReset()
    .mockResolvedValue(['{"nodes":[],"edges":[]}', revision("h1")]);
  mocks.save.mockReset().mockResolvedValue(revision("h2"));
});

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return {
    client,
    ...renderHook(() => useDrawingFile("v", "b.canvas"), { wrapper }),
  };
}

it("saves after the delay against the revision it read", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const { result } = setup();
  await waitFor(() => expect(result.current.contents).toBeDefined());
  act(() => result.current.change("one"));
  act(() => result.current.change("two"));
  expect(result.current.state).toBe("pending");
  await act(async () => {
    vi.advanceTimersByTime(DRAWING_SAVE_DELAY_MS);
  });
  await waitFor(() => expect(result.current.state).toBe("saved"));
  expect(mocks.save).toHaveBeenCalledTimes(1);
  expect(mocks.save).toHaveBeenCalledWith("v", "b.canvas", "two", "h1");
  vi.useRealTimers();
});

it("stops on a conflict and can keep the current drawing", async () => {
  mocks.save.mockRejectedValueOnce(
    Object.assign(new Error("changed"), { code: "conflict" }),
  );
  const { result } = setup();
  await waitFor(() => expect(result.current.contents).toBeDefined());
  act(() => result.current.change("mine"));
  await act(() => result.current.flush());
  expect(result.current.state).toBe("conflict");
  act(() => result.current.change("mine again"));
  await act(() => result.current.flush());
  expect(mocks.save).toHaveBeenCalledTimes(1);
  await act(() => result.current.keepMine());
  expect(mocks.save).toHaveBeenLastCalledWith(
    "v",
    "b.canvas",
    "mine again",
    undefined,
  );
  expect(result.current.state).toBe("saved");
});

it("keeps the choice open when keeping the drawing fails", async () => {
  mocks.save
    .mockRejectedValueOnce(conflict())
    .mockRejectedValueOnce(new Error("Disk full"));
  const { result } = setup();
  await waitFor(() => expect(result.current.contents).toBeDefined());
  act(() => result.current.change("mine"));
  await act(() => result.current.flush());
  await act(() => result.current.keepMine());
  expect(result.current).toMatchObject({
    state: "conflict",
    error: "Disk full",
  });
  await act(() => result.current.keepMine());
  expect(result.current).toMatchObject({ state: "saved", error: null });
  act(() => result.current.change("more"));
  await act(() => result.current.flush());
  expect(mocks.save).toHaveBeenLastCalledWith("v", "b.canvas", "more", "h2");
});

it("saves pending changes when the app flushes open documents", async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.contents).toBeDefined());
  act(() => result.current.change("flushed"));
  await act(() => flushOpenDocuments("v"));
  expect(mocks.save).toHaveBeenCalledWith("v", "b.canvas", "flushed", "h1");
});

it("keeps unsaved changes when a save fails, and blocks a rename", async () => {
  mocks.save.mockRejectedValue(new Error("Disk full"));
  const { result, unmount } = setup();
  await waitFor(() => expect(result.current.contents).toBeDefined());
  act(() => result.current.change("mine"));
  await act(() => expect(flushOpenDocuments("v")).rejects.toThrow());
  expect(result.current).toMatchObject({ state: "error", error: "Disk full" });
  unmount();
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2));
  expect(readDocumentDraft(draftKey)).toEqual({
    contents: "mine",
    baseHash: "h1",
  });

  mocks.save.mockResolvedValue(revision("h2"));
  const next = setup();
  await waitFor(() => expect(next.result.current.contents).toBe("mine"));
  await act(() => next.result.current.flush());
  expect(mocks.save).toHaveBeenLastCalledWith("v", "b.canvas", "mine", "h1");
  expect(readDocumentDraft(draftKey)).toBeUndefined();
});

it("keeps a conflicting drawing when the view closes", async () => {
  mocks.save.mockRejectedValue(conflict());
  const first = setup();
  await waitFor(() => expect(first.result.current.contents).toBeDefined());
  act(() => first.result.current.change("mine"));
  await act(() => first.result.current.flush());
  expect(first.result.current.state).toBe("conflict");
  first.unmount();

  mocks.read.mockResolvedValue(["theirs", revision("h9")]);
  const { result } = setup();
  await waitFor(() => expect(result.current.state).toBe("conflict"));
  expect(result.current.contents).toBe("mine");
  mocks.read.mockRejectedValueOnce(new Error("Gone"));
  await act(() => result.current.reload());
  expect(result.current).toMatchObject({ contents: "mine", error: "Gone" });
  await act(() => result.current.reload());
  expect(result.current).toMatchObject({ contents: "theirs", state: "saved" });
  expect(readDocumentDraft(draftKey)).toBeUndefined();
});

it("starts over when the file changes elsewhere and nothing is unsaved", async () => {
  const { result, client } = setup();
  await waitFor(() => expect(result.current.contents).toBeDefined());
  const changeOnDisk = async (contents: string, hash: string) => {
    mocks.read.mockResolvedValue([contents, revision(hash)]);
    await act(() =>
      client.invalidateQueries({ queryKey: fileKeys.detail("v", "b.canvas") }),
    );
  };
  await changeOnDisk("renamed card", "h5");
  await waitFor(() => expect(result.current.contents).toBe("renamed card"));
  expect(result.current.generation).toBe(1);
  act(() => result.current.change("next"));
  await changeOnDisk("other", "h6");
  // Unsaved work stays, and its save is checked against what it was based on.
  expect(result.current).toMatchObject({
    contents: "renamed card",
    generation: 1,
  });
  await act(() => result.current.flush());
  expect(mocks.save).toHaveBeenCalledWith("v", "b.canvas", "next", "h5");
});

it("turns a change on disk into a conflict while an edit is on its way", async () => {
  const { result, client } = setup();
  await waitFor(() => expect(result.current.contents).toBeDefined());
  const changeOnDisk = async (contents: string, hash: string) => {
    mocks.read.mockResolvedValue([contents, revision(hash)]);
    await act(() =>
      client.invalidateQueries({ queryKey: fileKeys.detail("v", "b.canvas") }),
    );
    // Let the view receive the new contents.
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  };
  act(() => result.current.hold());
  await changeOnDisk("theirs", "h5");
  expect(result.current.generation).toBe(0);
  // Nothing was edited after all, so the new contents can be shown.
  act(() => result.current.release());
  expect(result.current).toMatchObject({ contents: "theirs", generation: 1 });

  act(() => result.current.hold());
  await changeOnDisk("theirs again", "h6");
  act(() => result.current.change("mine"));
  mocks.save.mockRejectedValue(conflict());
  await act(() => result.current.flush());
  expect(mocks.save).toHaveBeenCalledWith("v", "b.canvas", "mine", "h5");
  expect(result.current.state).toBe("conflict");
});

it("does not start over from its own save", async () => {
  const { result, client } = setup();
  await waitFor(() => expect(result.current.contents).toBeDefined());
  act(() => result.current.change("mine"));
  await act(() => result.current.flush());
  mocks.read.mockResolvedValue(["mine", revision("h2")]);
  await act(() =>
    client.invalidateQueries({ queryKey: fileKeys.detail("v", "b.canvas") }),
  );
  expect(result.current.generation).toBe(0);
});

it("still shows unsaved contents when the file is gone", async () => {
  keepDocumentDraft(draftKey, { contents: "mine", baseHash: "h1" });
  mocks.read.mockRejectedValue(new Error("Not found"));
  const { result } = setup();
  await waitFor(() => expect(result.current.orphan).toBe("mine"));
  act(() => result.current.discardOrphan());
  await waitFor(() => expect(result.current.orphan).toBeUndefined());
  expect(result.current.loadError).toBeInstanceOf(Error);
});
