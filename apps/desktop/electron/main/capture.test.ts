import type { IpcMainInvokeEvent } from "electron";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  type Handler = (...args: never[]) => void;
  class FakeWindow {
    static all: FakeWindow[] = [];
    static getAllWindows = () => FakeWindow.all;
    handlers = new Map<string, Handler>();
    visible = false;
    destroyed = false;
    webContents = { mainFrame: { url: "" }, send: vi.fn() };
    constructor() {
      FakeWindow.all.push(this);
    }
    on(name: string, handler: Handler) {
      this.handlers.set(name, handler);
    }
    once(name: string, handler: Handler) {
      this.handlers.set(name, handler);
    }
    async loadURL(url: string) {
      this.webContents.mainFrame.url = url;
    }
    show() {
      this.visible = true;
    }
    hide() {
      this.visible = false;
    }
    focus() {}
    isVisible = () => this.visible;
    isDestroyed = () => this.destroyed;
    destroy() {
      this.destroyed = true;
      FakeWindow.all = FakeWindow.all.filter((window) => window !== this);
      (this.handlers.get("closed") as (() => void) | undefined)?.();
    }
  }
  return {
    FakeWindow,
    app: new Map<string, (...args: unknown[]) => void>(),
    register: vi.fn(),
    unregister: vi.fn(),
    handle: vi.fn(async () => "done"),
    shortcut: "",
    vault: { id: "v1", name: "Home", path: "/home" } as unknown,
  };
});
vi.mock("electron", () => ({
  app: {
    isPackaged: true,
    on: (name: string, handler: (...args: unknown[]) => void) =>
      mocks.app.set(name, handler),
  },
  BrowserWindow: mocks.FakeWindow,
  globalShortcut: { register: mocks.register, unregister: mocks.unregister },
}));
vi.mock("./handlers", () => ({ handleCommand: mocks.handle }));
vi.mock("./security", () => ({ secureWindow: vi.fn() }));
vi.mock("./window-title", () => ({ pinWindowTitle: vi.fn() }));
vi.mock("./brand", () => ({ brandIconPath: () => "" }));
vi.mock("./preload-path", () => ({ resolvePreloadScript: () => "" }));
vi.mock("./runtime", () => ({ isPackagedApp: () => true }));
vi.mock("./state", () => ({
  appState: { configDir: "", vaults: { forCapture: () => mocks.vault } },
}));
vi.mock("../native/settings", () => ({
  loadSettings: () => ({ captureShortcut: mocks.shortcut }),
}));

import {
  captureInvoke,
  captureShortcut,
  installCapture,
  isCaptureSender,
  openCapture,
  syncCaptureShortcut,
} from "./capture";

const windows = () => mocks.FakeWindow.all;
const sender = () => {
  const { webContents } = windows()[windows().length - 1];
  return {
    sender: webContents,
    senderFrame: webContents.mainFrame,
  } as unknown as IpcMainInvokeEvent;
};

beforeEach(() => {
  for (const window of windows()) window.destroy();
  vi.clearAllMocks();
  mocks.register.mockReturnValue(true);
  mocks.shortcut = "";
  syncCaptureShortcut();
  installCapture(vi.fn());
});

it("gives the capture window only what it needs, in its own Vault", async () => {
  openCapture();
  const event = sender();
  expect(isCaptureSender(event)).toBe(true);
  const entry = { vaultId: "v1", body: "Hi" };
  // The window has not been told its Vault yet.
  await expect(
    captureInvoke(event, "create_journal_entry", entry),
  ).rejects.toThrow();
  expect(await captureInvoke(event, "capture_state", {})).toEqual({
    vault: { id: "v1", name: "Home" },
  });
  await captureInvoke(event, "create_journal_entry", entry);
  expect(mocks.handle).toHaveBeenCalledWith("create_journal_entry", entry);
  mocks.handle.mockClear();
  for (const [command, vaultId] of [
    ["create_journal_entry", "v2"],
    ["save_file", "v1"],
    ["trash_path", "v1"],
    ["save_settings", "v1"],
  ])
    await expect(captureInvoke(event, command, { vaultId })).rejects.toThrow();
  expect(mocks.handle).not.toHaveBeenCalled();
  const other = { ...event, senderFrame: { url: "https://example.com" } };
  await expect(
    captureInvoke(other as never, "capture_state", {}),
  ).rejects.toThrow("Untrusted");
});

it("stays ready behind other windows and leaves with the last one", async () => {
  const main = new mocks.FakeWindow();
  mocks.app.get("browser-window-created")?.({}, main);
  openCapture();
  const capture = windows()[1];
  capture.show();
  await captureInvoke(sender(), "capture_close", {});
  expect(capture).toMatchObject({ visible: false, destroyed: false });
  openCapture();
  expect(windows()).toHaveLength(2);
  expect(capture.visible).toBe(true);
  // An open capture window outlives the main one, a hidden one does not.
  main.destroy();
  expect(capture.destroyed).toBe(false);
  await captureInvoke(sender(), "capture_close", {});
  expect(capture.destroyed).toBe(process.platform !== "darwin");
});

it("follows the shortcut in the settings and says when it is refused", () => {
  mocks.shortcut = "Control+Alt+J";
  syncCaptureShortcut();
  syncCaptureShortcut();
  expect(mocks.register).toHaveBeenCalledTimes(1);
  expect(captureShortcut()).toMatchObject({ registered: true });
  expect(captureShortcut().command).toMatch(/ --capture$/);
  mocks.register.mockReturnValue(false);
  mocks.shortcut = "Control+Alt+K";
  syncCaptureShortcut();
  expect(mocks.unregister).toHaveBeenCalledWith("Control+Alt+J");
  expect(captureShortcut().registered).toBe(false);
  mocks.register.mockImplementation(() => {
    throw new Error("Bad");
  });
  expect(() => syncCaptureShortcut()).not.toThrow();
});
