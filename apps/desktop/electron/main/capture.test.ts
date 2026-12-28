import type { IpcMainInvokeEvent } from "electron";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  type Handler = () => void;
  const app = new Map<string, (...args: unknown[]) => void>();
  class FakeWindow {
    static all: FakeWindow[] = [];
    static getAllWindows = () => FakeWindow.all;
    handlers: [string, Handler][] = [];
    visible = false;
    destroyed = false;
    webContents = { mainFrame: { url: "" }, send: vi.fn() };
    constructor() {
      FakeWindow.all.push(this);
      // Electron tells the app before the constructor returns.
      app.get("browser-window-created")?.({}, this);
    }
    on(name: string, handler: Handler) {
      this.handlers.push([name, handler]);
    }
    once(name: string, handler: Handler) {
      this.on(name, handler);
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
    isFocused = () => true;
    isVisible = () => {
      if (this.destroyed) throw new TypeError("Object has been destroyed");
      return this.visible;
    };
    isDestroyed = () => this.destroyed;
    destroy() {
      this.destroyed = true;
      FakeWindow.all = FakeWindow.all.filter((window) => window !== this);
      for (const [name, handler] of this.handlers)
        if (name === "closed") handler();
    }
  }
  return {
    FakeWindow,
    app,
    copied: false,
    clipboard: {
      text: "",
      mark: "",
      readText: async () => mocks.clipboard.text,
      has: async (type: string) =>
        type ===
        `electron application/osclipboard;format="${mocks.clipboard.mark}"`,
    },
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
  clipboard: mocks.clipboard,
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
  loadSettings: () => ({
    captureShortcut: mocks.shortcut,
    captureCopiedText: mocks.copied,
  }),
}));

import {
  captureInvoke,
  captureShortcut,
  installCapture,
  isCaptureSender,
  openCapture,
  syncCaptureShortcut,
} from "./capture";
import { hidesOnClose, installQuietWindows } from "./quiet-windows";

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
  installQuietWindows();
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
  // A project in the title of an issue needs the names of the projects.
  await captureInvoke(event, "list_projects", { vaultId: "v1" });
  expect(mocks.handle).toHaveBeenLastCalledWith("list_projects", {
    vaultId: "v1",
  });
  mocks.handle.mockClear();
  for (const [command, vaultId] of [
    ["create_journal_entry", "v2"],
    ["list_projects", "v2"],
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

it("gives copied text on request, and at the start only when it may", async () => {
  openCapture();
  const read = (start: boolean) =>
    captureInvoke(sender(), "capture_copied_text", { start });
  mocks.copied = false;
  mocks.clipboard.text = " One\r\nTwo\n";
  expect(await read(true)).toBe("");
  expect(await read(false)).toBe("One\nTwo");
  mocks.copied = true;
  expect(await read(true)).toBe("");
  mocks.clipboard.text = "Three";
  expect(await read(true)).toBe("Three");
  expect(await read(true)).toBe("");
  expect(await read(false)).toBe("Three");
  mocks.clipboard.text = "hunter2";
  mocks.clipboard.mark = "x-kde-passwordManagerHint";
  expect(await read(true)).toBe("");
  mocks.clipboard.mark = "";
  mocks.clipboard.text = "a".repeat(500_001);
  expect(await read(true)).toBe("");
  await expect(read(false)).rejects.toThrow("too long");
});

it("stays ready behind other windows and leaves with the last one", async () => {
  const main = new mocks.FakeWindow();
  openCapture();
  const capture = windows()[1];
  capture.show();
  await captureInvoke(sender(), "capture_close", {});
  expect(capture).toMatchObject({ visible: false, destroyed: false });
  openCapture();
  expect(windows()).toHaveLength(2);
  expect(capture.visible).toBe(true);
  openCapture();
  expect(
    capture.webContents.send.mock.calls.map(([, state]) => state.open),
  ).toEqual([false, true]);
  // An open capture window outlives the main one, a hidden one does not.
  main.destroy();
  expect(capture.destroyed).toBe(false);
  await captureInvoke(sender(), "capture_close", {});
  expect(capture.destroyed).toBe(process.platform !== "darwin");
});

it("leaves no hidden window behind when the last one closes", async () => {
  const main = new mocks.FakeWindow();
  const floating = new mocks.FakeWindow();
  hidesOnClose(floating as never);
  openCapture();
  windows()[2].show();
  // Both are hidden, and neither keeps the other.
  await captureInvoke(sender(), "capture_close", {});
  expect(windows()).toHaveLength(3);
  main.destroy();
  if (process.platform !== "darwin") expect(windows()).toEqual([]);
});

it("closes without an error when Copper quits", () => {
  // An error here opens a dialog, and Copper waits for it instead of quitting.
  openCapture();
  const [alone] = windows();
  expect(() => alone.destroy()).not.toThrow();
  const main = new mocks.FakeWindow();
  openCapture();
  const capture = windows()[1];
  mocks.app.get("before-quit")?.();
  expect(() => {
    main.destroy();
    if (!capture.destroyed) capture.destroy();
  }).not.toThrow();
  expect(windows()).toEqual([]);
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
