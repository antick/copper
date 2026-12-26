import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commandFromKeyboard } from "@/app/commands/registry";
import { createCopperEditor } from "@/features/editor/create-editor";
import { HotkeysSettings } from "@/features/settings/hotkeys";
import {
  applyShortcuts,
  parseShortcuts,
} from "@/features/shortcuts/shortcut-store";
import { keyLabel, keyOfEvent } from "../../../shared/key-names";

const saved = vi.hoisted(() => ({ settings: { shortcuts: "" } }));
vi.mock("@/features/settings/settings-provider", () => ({
  useSettings: () => saved.settings,
  useSaveSettings: () => ({
    mutate: (next: { shortcuts: string }) => {
      saved.settings = next;
    },
  }),
}));

const down = (key: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
beforeEach(() => {
  saved.settings = { shortcuts: "" };
});
afterEach(() => applyShortcuts(""));

it("names keys the same way on every keyboard", () => {
  expect(
    keyOfEvent(down("?", { ctrlKey: true, shiftKey: true, code: "Slash" })),
  ).toBe("Mod-Shift-/");
  expect(
    keyOfEvent(down("&", { ctrlKey: true, shiftKey: true, code: "Digit7" })),
  ).toBe("Mod-Shift-7");
  expect(keyOfEvent(down("å", { altKey: true, code: "KeyA" }))).toBe("Alt-a");
  expect(keyOfEvent(down("Shift", { shiftKey: true }))).toBe("");
  expect(keyLabel("Mod-Alt-Shift-k", false)).toBe("Ctrl+Alt+Shift+K");
  expect(keyLabel("Mod-Alt-Shift-k", true)).toBe("⌥⇧⌘K");
  expect(keyLabel("Mod--", false)).toBe("Ctrl+-");
});

it("uses changed keys for commands and gives the old ones up", () => {
  const search = down("f", { ctrlKey: true, shiftKey: true });
  expect(commandFromKeyboard(search)).toBe("global-search");
  applyShortcuts('{"global-search":"Mod-g","save":""}');
  expect(commandFromKeyboard(search)).toBeUndefined();
  expect(commandFromKeyboard(down("g", { ctrlKey: true }))).toBe(
    "global-search",
  );
  expect(commandFromKeyboard(down("s", { ctrlKey: true }))).toBeUndefined();
  expect(parseShortcuts("[broken")).toEqual({});
  expect(parseShortcuts('{"a":1,"b":"F5"}')).toEqual({ b: "F5" });
});

it("changes the keys of an editor that is open", () => {
  const view = createCopperEditor({ parent: document.body, doc: "word" });
  view.dispatch({ selection: { anchor: 0, head: 4 } });
  act(() => applyShortcuts('{"edit-bold":"Mod-j"}'));
  view.contentDOM.dispatchEvent(down("b", { ctrlKey: true, keyCode: 66 }));
  expect(view.state.doc.toString()).toBe("word");
  view.contentDOM.dispatchEvent(down("j", { ctrlKey: true, keyCode: 74 }));
  expect(view.state.doc.toString()).toBe("**word**");
  view.destroy();
});

it("records keys, takes them from another command and resets", () => {
  const { rerender } = render(<HotkeysSettings place="app" platform="linux" />);
  const change = (name: RegExp, key: KeyboardEvent) => {
    fireEvent.click(screen.getByRole("button", { name }));
    const button = screen.getByRole("button", { name: /Press the new keys/ });
    act(() => {
      button.dispatchEvent(key);
    });
    rerender(<HotkeysSettings place="app" platform="linux" />);
  };
  change(/^New note: Ctrl\+N/, down("s"));
  expect(saved.settings.shortcuts).toBe("");
  expect(screen.getByRole("status")).toHaveTextContent("Use Ctrl or Alt");
  fireEvent.keyDown(
    screen.getByRole("button", { name: /Press the new keys/ }),
    { key: "Escape" },
  );
  change(/^New note: Ctrl\+N/, down("s", { ctrlKey: true }));
  expect(JSON.parse(saved.settings.shortcuts)).toEqual({
    save: "",
    "new-note": "Mod-s",
  });
  expect(screen.getByRole("status")).toHaveTextContent(
    "“Save” used Ctrl+S and has no shortcut now.",
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Reset the shortcut of Save" }),
  );
  expect(JSON.parse(saved.settings.shortcuts)).toEqual({ "new-note": "Mod-s" });
  rerender(<HotkeysSettings place="app" platform="linux" />);
  fireEvent.click(screen.getByRole("button", { name: "Reset all" }));
  expect(saved.settings.shortcuts).toBe("");
});
