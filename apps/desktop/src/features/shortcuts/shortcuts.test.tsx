import { act, fireEvent, render, screen, within } from "@testing-library/react";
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

it("goes by the sign that a key types, not by its place", () => {
  const command = (key: string, code: string, shiftKey = false) =>
    commandFromKeyboard(down(key, { ctrlKey: true, code, shiftKey }));
  // German: - is where / is on US keyboards, and / is above the 7.
  expect(command("-", "Slash")).toBeUndefined();
  expect(command("/", "Digit7", true)).toBe("toggle-live-preview");
  expect(command("?", "Minus", true)).toBe("keyboard-shortcuts");
  expect(command("+", "BracketRight")).toBeUndefined();
  expect(command("#", "Backslash")).toBe("open-to-side");
  expect(command("'", "Backslash", true)).toBe("focus-other-pane");
  // French: ; is where , is, and digits need Shift.
  expect(command(";", "Comma")).toBeUndefined();
  expect(command(",", "KeyM")).toBe("settings");
  expect(command("/", "Period", true)).toBe("toggle-live-preview");
  // US.
  expect(command("-", "Minus")).toBeUndefined();
  expect(command("/", "Slash")).toBe("toggle-live-preview");
  expect(command("}", "BracketRight", true)).toBe("next-tab");
  expect(keyOfEvent(down("Ö", { ctrlKey: true, code: "Semicolon" }))).toBe(
    "Mod-ö",
  );
  expect(keyOfEvent(down("÷", { altKey: true, code: "Slash" }))).toBe("Alt-/");
});

it("runs an editor command with a chosen sign on any keyboard", () => {
  const view = createCopperEditor({ parent: document.body, doc: "word" });
  view.dispatch({ selection: { anchor: 0, head: 4 } });
  act(() => applyShortcuts('{"edit-upper":"Mod-Shift-/"}'));
  // German Shift+ß.
  const press = down("?", { ctrlKey: true, shiftKey: true, code: "Minus" });
  view.contentDOM.dispatchEvent(press);
  expect(view.state.doc.toString()).toBe("WORD");
  expect(press.defaultPrevented).toBe(true);
  view.destroy();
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

/**
 * A button in the one part of the settings that shows this text. A search by
 * role works out the styles of each button it looks at, and the whole table
 * has over a hundred, so it looks in that part alone.
 */
const buttonBy = (text: string, name: string | RegExp) => {
  const part = screen
    .getByText(text)
    .closest<HTMLElement>("tr, .copper-hotkey-tools");
  if (!part) throw new Error(`“${text}” is not in the shortcut settings`);
  return within(part).getByRole("button", { name });
};

it("records keys, takes them from another command and resets", () => {
  const { rerender } = render(<HotkeysSettings place="app" platform="linux" />);
  const change = (label: string, name: RegExp, key: KeyboardEvent) => {
    fireEvent.click(buttonBy(label, name));
    const button = buttonBy("Press keys…", /Press the new keys/);
    act(() => {
      button.dispatchEvent(key);
    });
    rerender(<HotkeysSettings place="app" platform="linux" />);
  };
  change("New note", /^New note: Ctrl\+N/, down("s"));
  expect(saved.settings.shortcuts).toBe("");
  expect(screen.getByRole("status")).toHaveTextContent("Use Ctrl or Alt");
  fireEvent.keyDown(buttonBy("Press keys…", /Press the new keys/), {
    key: "Escape",
  });
  change("New note", /^New note: Ctrl\+N/, down("s", { ctrlKey: true }));
  expect(JSON.parse(saved.settings.shortcuts)).toEqual({
    save: "",
    "new-note": "Mod-s",
  });
  expect(screen.getByRole("status")).toHaveTextContent(
    "“Save” used Ctrl+S and has no shortcut now.",
  );
  fireEvent.click(buttonBy("Save", "Reset the shortcut of Save"));
  // Its first key goes back to it, so the other command loses it.
  expect(JSON.parse(saved.settings.shortcuts)).toEqual({ "new-note": "" });
  expect(screen.getByRole("status")).toHaveTextContent(
    "“New note” used Ctrl+S and has no shortcut now.",
  );
  rerender(<HotkeysSettings place="app" platform="linux" />);
  fireEvent.click(buttonBy("New note", "Reset the shortcut of New note"));
  expect(saved.settings.shortcuts).toBe("");
  expect(screen.queryByRole("status")).toBeNull();
  rerender(<HotkeysSettings place="app" platform="linux" />);
  change("New note", /^New note: Ctrl\+N/, down("s", { ctrlKey: true }));
  rerender(<HotkeysSettings place="app" platform="linux" />);
  fireEvent.click(buttonBy("Reset all", "Reset all"));
  expect(saved.settings.shortcuts).toBe("");
});
