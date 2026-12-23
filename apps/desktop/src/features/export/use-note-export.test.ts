import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const exportNote = vi.hoisted(() => vi.fn());
vi.mock("@/features/export/note-export", () => ({ exportNote }));

import { useNoteExport } from "@/features/export/use-note-export";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

it("keeps the progress message while the export waits, then hides the result", async () => {
  let finish: (result: "saved") => void = () => undefined;
  exportNote.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { result } = renderHook(() => useNoteExport("vault"));
  let running: Promise<void> = Promise.resolve();
  act(() => {
    running = result.current.run("Note.md", "pdf");
  });
  expect(result.current.message?.text).toBe("Exporting PDF…");

  // The save dialog can stay open for a long time.
  act(() => vi.advanceTimersByTime(60_000));
  expect(result.current.message?.text).toBe("Exporting PDF…");
  expect(result.current.busy).toBe(true);

  await act(async () => {
    finish("saved");
    await running;
  });
  expect(result.current.message?.text).toBe("PDF export saved.");
  act(() => vi.advanceTimersByTime(5000));
  expect(result.current.message).toBeNull();
});
