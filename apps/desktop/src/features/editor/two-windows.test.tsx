import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { queryClient } from "@/app/query-client";
import {
  documentDraftKey,
  readDocumentDraft,
} from "@/features/editor/document-drafts";
import {
  togglePrivateMode,
  usePrivateMode,
} from "@/features/editor/private-mode";
import { useEditorDocument } from "@/features/editor/use-editor-document";
import { flushOpenDocuments, handleNoteWindowEvent } from "@/lib/copper/events";

const disk = vi.hoisted(() => ({ text: "one" }));
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      read: async () => [disk.text, { hash: disk.text }],
      save: async (_vault: string, _path: string, text: string) => {
        disk.text = text;
        return { hash: text };
      },
    },
  },
}));

const key = documentDraftKey("v", "a.md");
const note = { vaultId: "v", path: "a.md", float: false };
let listeners: ((event: unknown) => void)[] = [];
const be = (more: object) => {
  window.copperDesktop = {
    run: "now",
    on: (_channel: string, handler: (event: unknown) => void) => {
      listeners.push(handler);
      return () => undefined;
    },
    ...more,
  } as unknown as typeof window.copperDesktop;
};
/** The other window has the same store and modules of its own. */
async function otherWindow() {
  vi.resetModules();
  const own = await import("@/features/editor/document-drafts");
  const as =
    <Args extends unknown[], Result>(run: (...args: Args) => Result) =>
    (...args: Args) => {
      be({ note });
      try {
        return run(...args);
      } finally {
        be({});
      }
    };
  return {
    keep: as(own.keepDocumentDraft),
    read: as(own.readDocumentDraft),
    clear: as(own.clearDocumentDraft),
  };
}
const changed = () =>
  act(async () => {
    const event = { type: "modified", path: "a.md" } as const;
    for (const listener of listeners) listener(event);
    await handleNoteWindowEvent("v", event);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

beforeEach(() => {
  listeners = [];
  disk.text = "one";
  queryClient.clear();
  localStorage.clear();
  be({});
});
afterEach(() => {
  window.copperDesktop = undefined;
});

it("shows what another window saves while the user types there", async () => {
  const other = await otherWindow();
  const { result } = renderHook(() => useEditorDocument("v", "a.md"), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  await waitFor(() => expect(result.current.query.data).toBeDefined());
  disk.text = "one two";
  other.keep(key, { contents: "one two t", baseHash: "one two" });
  await changed();
  expect(result.current.conflict).toBe(false);
  expect(result.current.query.data?.[0]).toBe("one two");
  expect(readDocumentDraft(key)).toBeUndefined();

  // An action for all notes waits until the other window has saved.
  let ready = false;
  const flushed = flushOpenDocuments("v").then(() => {
    ready = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 120));
  expect(ready).toBe(false);
  disk.text = "one two t";
  other.clear(key, "one two t");
  await flushed;
  await changed();
  expect(result.current.query.data?.[0]).toBe("one two t");
});

it("takes over a draft only when its window is gone", async () => {
  const other = await otherWindow();
  const draft = { contents: "text", baseHash: "one" };
  other.keep(key, draft);
  expect(readDocumentDraft(key)).toBeUndefined();
  be({ run: "later" });
  const { readDocumentDraft: readLater } = await otherModules();
  expect(readLater(key)).toEqual(draft);
  // Now it belongs to this window, and nobody else takes it.
  expect(JSON.parse(localStorage.getItem(key) ?? "").owner).toBe("later main");
});
it("gives back its drafts when it closes", async () => {
  const other = await otherWindow();
  const draft = { contents: "text", baseHash: "one" };
  other.keep(key, draft);
  be({ note });
  window.dispatchEvent(new Event("pagehide"));
  be({});
  expect(readDocumentDraft(key)).toEqual(draft);
});
async function otherModules() {
  vi.resetModules();
  return import("@/features/editor/document-drafts");
}

it("makes all windows private, until Copper starts again", async () => {
  const { result } = renderHook(() => usePrivateMode());
  act(() => togglePrivateMode());
  expect(result.current).toBe(true);
  const { usePrivateMode: useLater } = await privateModule();
  expect(renderHook(() => useLater()).result.current).toBe(true);
  // Another window turns it off.
  localStorage.removeItem("copper:private");
  act(() => {
    window.dispatchEvent(
      new StorageEvent("storage", { key: "copper:private" }),
    );
  });
  expect(result.current).toBe(false);
  expect(document.documentElement).not.toHaveAttribute("data-private");
  act(() => togglePrivateMode());
  be({ run: "later" });
  const { usePrivateMode: useNext } = await privateModule();
  expect(renderHook(() => useNext()).result.current).toBe(false);
  be({});
  act(() => togglePrivateMode());
});
async function privateModule() {
  vi.resetModules();
  return import("@/features/editor/private-mode");
}
