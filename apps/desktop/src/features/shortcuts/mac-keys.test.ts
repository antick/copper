import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** The editor library and Copper look at it when they load. */
const pretend = (platform: string) => {
  vi.resetModules();
  vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
};
beforeEach(() => pretend("MacIntel"));
afterEach(() => vi.restoreAllMocks());

it("starts with keys that type nothing on a Mac", async () => {
  const { EDITOR_COMMANDS } = await import("@/features/editor/editor-commands");
  for (const { id, keys } of EDITOR_COMMANDS)
    for (const key of keys) expect(key, id).not.toMatch(/^Alt-(?:Shift-)?.$/);
});

it("starts with no keys that macOS keeps for itself", async () => {
  const { EDITOR_COMMANDS } = await import("@/features/editor/editor-commands");
  const { commandDefinitions, firstKeysOf } = await import(
    "@/app/commands/registry"
  );
  const used = [
    ...EDITOR_COMMANDS.flatMap(({ keys }) => keys),
    ...commandDefinitions.flatMap(({ id }) => firstKeysOf(id)),
  ];
  // Dock, hide, minimize, quit, screenshots, Spotlight and Force Quit.
  for (const key of [
    "Mod-Alt-d",
    "Mod-h",
    "Mod-Alt-h",
    "Mod-m",
    "Mod-q",
    "Mod-Shift-q",
    "Mod-Shift-3",
    "Mod-Shift-4",
    "Mod-Shift-5",
    "Mod-Space",
    "Mod-Alt-Space",
    "Mod-Alt-Escape",
  ])
    expect(used).not.toContain(key);
  expect(firstKeysOf("daily-note")).toEqual(["Mod-Alt-t"]);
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

it.each([
  ["MacIntel", ["Mod-b", "Mod-k"]],
  // The app shows Ctrl with Page Up and Page Down for tabs here.
  ["Linux x86_64", ["Mod-Shift-[", "Mod-Shift-]", "Mod-b", "Mod-k"]],
])(
  "shares only the keys that are meant to be shared on %s",
  async (platform, meant) => {
    pretend(platform);
    const { EDITOR_COMMANDS } = await import(
      "@/features/editor/editor-commands"
    );
    const { commandDefinitions, firstKeysOf } = await import(
      "@/app/commands/registry"
    );
    const editor = new Set(EDITOR_COMMANDS.flatMap(({ keys }) => keys));
    const app = commandDefinitions.flatMap(({ id }) => firstKeysOf(id));
    expect(app.filter((key) => editor.has(key)).sort()).toEqual(meant);
  },
);

it("folds with Option and leaves the keys for tabs to the app on a Mac", async () => {
  const { createCopperEditor } = await import(
    "@/features/editor/create-editor"
  );
  const { commandFromKeyboard } = await import("@/app/commands/registry");
  const { foldedRanges } = await import("@codemirror/language");
  const view = createCopperEditor({
    parent: document.body,
    doc: "## A\n\ntext here\n\n## B\n\nmore",
  });
  view.dispatch({ selection: { anchor: 10 } });
  const press = (key: string, more: KeyboardEventInit) => {
    const event = new KeyboardEvent("keydown", {
      key,
      metaKey: true,
      bubbles: true,
      cancelable: true,
      ...more,
    });
    view.contentDOM.dispatchEvent(event);
    return event;
  };
  const left = { code: "BracketLeft", keyCode: 219 };
  const right = { code: "BracketRight", keyCode: 221 };
  for (const [key, place, command] of [
    ["{", left, "previous-tab"],
    ["}", right, "next-tab"],
  ] as const) {
    const event = press(key, { ...place, shiftKey: true });
    expect(event.defaultPrevented).toBe(false);
    expect(commandFromKeyboard(event)).toBe(command);
  }
  expect(foldedRanges(view.state).size).toBe(0);
  expect(view.state.selection.main.head).toBe(10);
  // Option turns the brackets into quotation marks.
  press("“", { ...left, altKey: true });
  expect(foldedRanges(view.state).size).toBe(1);
  press("‘", { ...right, altKey: true });
  expect(foldedRanges(view.state).size).toBe(0);
  view.destroy();
});
