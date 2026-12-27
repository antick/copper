import { afterEach, beforeEach, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  // The editor library and Copper look at it when they load.
  vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
});
afterEach(() => vi.restoreAllMocks());

it("starts with keys that type nothing on a Mac", async () => {
  const { EDITOR_COMMANDS } = await import("@/features/editor/editor-commands");
  for (const { id, keys } of EDITOR_COMMANDS)
    for (const key of keys) expect(key, id).not.toMatch(/^Alt-(?:Shift-)?.$/);
});

it("goes by sentences on a Mac", async () => {
  const { createCopperEditor } = await import(
    "@/features/editor/create-editor"
  );
  const view = createCopperEditor({
    parent: document.body,
    doc: "One two. Three four. Five.",
  });
  const press = (key: string, more: KeyboardEventInit) => {
    view.dispatch({ selection: { anchor: 12 } });
    const event = new KeyboardEvent("keydown", {
      key,
      altKey: true,
      bubbles: true,
      cancelable: true,
      ...more,
    });
    view.contentDOM.dispatchEvent(event);
    return view.state.selection.main.head;
  };
  expect(press("ArrowRight", { metaKey: true })).toBe(20);
  expect(press("ArrowLeft", { metaKey: true })).toBe(9);
  expect(press("å", { code: "KeyA", keyCode: 65 })).toBe(12);
  view.destroy();
});
