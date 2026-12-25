import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  openAssistant,
  selectedText,
  useAssistant,
} from "@/features/assistant/assistant-store";
import { ASSISTANT_KEY, useAssistantSetup } from "@/features/assistant/queries";

vi.mock("@/lib/copper", () => ({
  copper: {
    assistant: {
      state: async () => ({ ready: true }),
      subscribe: () => () => undefined,
    },
  },
}));

beforeEach(() => {
  document.body.innerHTML =
    '<div class="copper-pane-editor"><div class="copper-scroll"><p id="text">Secret plan</p></div></div><p id="other">Sidebar</p>';
});
afterEach(() => {
  document.body.replaceChildren();
});

function select(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(id);
  window.getSelection()?.selectAllChildren(node);
  document.dispatchEvent(new Event("selectionchange"));
}

async function setup() {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(
    ({ vault, path }) => {
      useAssistantSetup(vault, path);
      return useAssistant();
    },
    { wrapper, initialProps: { vault: "v1", path: "a.md" } },
  );
  await waitFor(() => expect(view.result.current.ready).toBe(true));
  return { client, ...view };
}

it("offers a selection only for the file it was made in", async () => {
  const { rerender } = await setup();
  select("text");
  expect(selectedText("a.md")).toMatchObject({ text: "Secret plan" });
  // Focus moves to the command palette, which must not forget it.
  select("other");
  expect(selectedText("a.md")).toMatchObject({ text: "Secret plan" });
  rerender({ vault: "v1", path: "b.md" });
  expect(selectedText("b.md")).toBeNull();
});

it("drops the panel and the selection with the Vault", async () => {
  const { result, rerender } = await setup();
  select("text");
  act(() => openAssistant({ kind: "summary", path: "a.md" }));
  expect(result.current.target).not.toBeNull();
  rerender({ vault: "v2", path: "a.md" });
  expect(result.current.target).toBeNull();
  expect(selectedText("a.md")).toBeNull();
});

it("closes the panel when the assistant is turned off", async () => {
  const { result, client } = await setup();
  act(() => openAssistant({ kind: "summary", path: "a.md" }));
  act(() => {
    client.setQueryData(ASSISTANT_KEY, { ready: false });
  });
  await waitFor(() => expect(result.current.target).toBeNull());
});
