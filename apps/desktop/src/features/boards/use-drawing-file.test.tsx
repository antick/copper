import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  DRAWING_SAVE_DELAY_MS,
  useDrawingFile,
} from "@/features/boards/use-drawing-file";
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

beforeEach(() => {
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
  return renderHook(() => useDrawingFile("v", "b.canvas"), { wrapper });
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

it("saves pending changes when the app flushes open documents", async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.contents).toBeDefined());
  act(() => result.current.change("flushed"));
  await act(() => flushOpenDocuments("v"));
  expect(mocks.save).toHaveBeenCalledWith("v", "b.canvas", "flushed", "h1");
});
