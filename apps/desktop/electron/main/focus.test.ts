import { EventEmitter } from "node:events";
import type { WebContents } from "electron";
import { globalShortcut } from "electron";
import { beforeEach, expect, it, vi } from "vitest";
import { focusDesktop } from "./focus";

vi.mock("electron", () => ({
  app: { isPackaged: false, getAppPath: () => "." },
  nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
  globalShortcut: { register: vi.fn(), unregister: vi.fn() },
}));
const key = "CommandOrControl+Alt+Shift+F";
function renderer() {
  return Object.assign(new EventEmitter(), {
    send: vi.fn(),
    isDestroyed: () => false,
  }) as unknown as WebContents;
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(globalShortcut.register).mockReturnValue(true);
});
it("reports failed registration and allows a later retry", () => {
  const owner = renderer();
  vi.mocked(globalShortcut.register).mockReturnValueOnce(false);
  expect(focusDesktop(owner, { shortcut: true })).toBe(false);
  expect(focusDesktop(owner, { shortcut: true })).toBe(true);
  const toggle = vi.mocked(globalShortcut.register).mock.calls[1][1];
  toggle();
  expect(owner.send).toHaveBeenCalledWith("focus:action", "toggle");
  focusDesktop(owner, { active: true, shortcut: false });
  expect(globalShortcut.unregister).toHaveBeenCalledExactlyOnceWith(key);
});
it("releases the shortcut when switching Vaults in the same window", () => {
  const owner = renderer();
  focusDesktop(owner, { shortcut: true });
  focusDesktop(owner, { event: "clear", active: false, shortcut: false });
  focusDesktop(owner, { event: "sync", active: false, shortcut: false });
  expect(globalShortcut.unregister).toHaveBeenCalledExactlyOnceWith(key);
  expect(globalShortcut.register).toHaveBeenCalledOnce();
});
it("transfers ownership and cleans up only when the current window closes", () => {
  const first = renderer(),
    second = renderer();
  focusDesktop(first, { shortcut: true });
  focusDesktop(second, { shortcut: true });
  first.emit("destroyed");
  expect(globalShortcut.unregister).toHaveBeenCalledExactlyOnceWith(key);
  vi.mocked(globalShortcut.register).mock.calls[1][1]();
  expect(second.send).toHaveBeenCalledWith("focus:action", "toggle");
  expect(first.send).not.toHaveBeenCalled();
  second.emit("destroyed");
  expect(globalShortcut.unregister).toHaveBeenCalledTimes(2);
});
