import { expect, it } from "vitest";
import {
  acceleratorFromEvent,
  acceleratorLabel,
  normalizeAccelerator,
} from "../../../shared/accelerator";

const press = (key: string, code: string, modifiers = {}) => ({
  key,
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...modifiers,
});

it("accepts only combinations that leave normal typing alone", () => {
  expect(normalizeAccelerator("Alt+Control+J")).toBe("Control+Alt+J");
  expect(normalizeAccelerator("F9")).toBe("F9");
  for (const value of ["J", "Shift+J", "Control+", "Control+Control+J", "x", 4])
    expect(normalizeAccelerator(value)).toBe("");
});

it("reads the keys that were pressed", () => {
  const alt = { altKey: true };
  // Alt types another letter on macOS.
  expect(acceleratorFromEvent(press("∆", "KeyJ", alt), true)).toBe("Alt+J");
  expect(
    acceleratorFromEvent(press(" ", "Space", { metaKey: true }), false),
  ).toBe("Super+Space");
  expect(acceleratorFromEvent(press("Control", "ControlLeft"), false)).toBe("");
  expect(acceleratorLabel("Control+Alt+J", false)).toBe("Ctrl+Alt+J");
  expect(acceleratorLabel("Command+Shift+J", true)).toBe("⌘⇧J");
});
