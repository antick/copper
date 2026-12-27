import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void;
  const app = new Map<string, Handler>();
  class FakeWindow {
    static all: FakeWindow[] = [];
    static getAllWindows = () => FakeWindow.all;
    handlers: [string, Handler][] = [];
    visible = false;
    destroyed = false;
    constructor(readonly options: { title: string }) {
      FakeWindow.all.push(this);
      app.get("browser-window-created")?.({}, this);
    }
    on(name: string, handler: Handler) {
      this.handlers.push([name, handler]);
    }
    once(name: string, handler: Handler) {
      this.on(name, handler);
    }
    emit(name: string, event?: unknown) {
      for (const [own, handler] of this.handlers)
        if (own === name) handler(event);
    }
    close() {
      let stays = false;
      const preventDefault = () => {
        stays = true;
      };
      this.emit("close", { preventDefault });
      if (!stays) this.destroy();
    }
    hide() {
      this.visible = false;
    }
    async loadURL() {}
    show() {
      this.visible = true;
    }
    focus() {}
    title = "";
    setTitle(title: string) {
      this.title = title;
    }
    webContents = { send: vi.fn() };
    isMinimized = () => false;
    isFocused = () => false;
    isVisible = () => this.visible;
    isDestroyed = () => this.destroyed;
    setVisibleOnAllWorkspaces() {}
    destroy() {
      this.destroyed = true;
      FakeWindow.all = FakeWindow.all.filter((window) => window !== this);
      this.emit("closed");
    }
  }
  const vault = { id: "v1", name: "Home", path: "" };
  return { FakeWindow, app, vault, state: { configDir: "" } };
});
vi.mock("electron", () => ({
  app: {
    on: (name: string, handler: () => void) => mocks.app.set(name, handler),
  },
  BrowserWindow: mocks.FakeWindow,
  globalShortcut: { register: vi.fn(), unregister: vi.fn() },
}));
vi.mock("./handlers", () => ({
  handleCommand: vi.fn(),
  editSelection: vi.fn(),
  onMoved: vi.fn(),
}));
vi.mock("./security", () => ({ secureWindow: vi.fn() }));
vi.mock("./confirm-before-unload", () => ({
  confirmBeforeUnload: vi.fn(),
  deferCloseWhileSaving: vi.fn(),
}));
vi.mock("./window-title", () => ({ pinWindowTitle: vi.fn() }));
vi.mock("./brand", () => ({ brandIconPath: () => "" }));
vi.mock("./preload-path", () => ({ resolvePreloadScript: () => "" }));
vi.mock("./runtime", () => ({ isPackagedApp: () => true }));
vi.mock("./state", () => ({
  appState: Object.assign(mocks.state, {
    vaults: {
      get: () => mocks.vault,
      openForWindow: () => mocks.vault,
      forCapture: () => mocks.vault,
    },
  }),
}));

import { onMoved } from "./handlers";
import {
  floatNote,
  installNoteWindows,
  openNoteWindow,
  sendToNoteWindows,
  toggleFloatingNote,
} from "./note-window";
import { installQuietWindows } from "./quiet-windows";

const windows = () => mocks.FakeWindow.all;
beforeEach(() => {
  const home = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "copper-float-")),
  );
  mocks.vault.path = home;
  mocks.state.configDir = home;
  for (const name of ["a.md", "b.md", "c.md"])
    fs.writeFileSync(path.join(home, name), name);
  installQuietWindows();
});
afterEach(() => {
  for (const window of [...windows()]) window.destroy();
  fs.rmSync(mocks.vault.path, { recursive: true, force: true });
});

it("replaces the only window without ending Copper", () => {
  floatNote("v1", "a.md");
  const [old] = windows();
  old.emit("ready-to-show");
  // Its note goes away, so the shortcut makes another one.
  fs.rmSync(path.join(mocks.vault.path, "a.md"));
  toggleFloatingNote();
  expect(windows()).toHaveLength(2);
  expect(old.destroyed).toBe(false);
  windows()[1].emit("ready-to-show");
  expect(old.destroyed).toBe(true);
  expect(windows()).toMatchObject([{ visible: true }]);
});

it("keeps the note that was chosen last, whichever loads first", () => {
  floatNote("v1", "a.md");
  windows()[0].emit("ready-to-show");
  floatNote("v1", "b.md");
  floatNote("v1", "c.md");
  const [, second, third] = windows();
  second.emit("ready-to-show");
  expect(third.destroyed).toBe(false);
  third.emit("ready-to-show");
  expect(windows()).toEqual([third]);
});

it("goes with a note that moves, and hears only of its own Vault", () => {
  installNoteWindows(vi.fn());
  const [follow] = vi.mocked(onMoved).mock.calls[0];
  fs.mkdirSync(path.join(mocks.vault.path, "Work"));
  fs.writeFileSync(path.join(mocks.vault.path, "Work/Plan.md"), "x");
  openNoteWindow({ vaultId: "v1", path: "Work/Plan.md", float: false });
  floatNote("v1", "a.md");
  const [own, floating] = windows();
  follow("other", "Work", "Old");
  follow("v1", "Wor", "Old");
  expect(own.webContents.send).not.toHaveBeenCalled();
  follow("v1", "Work", "Archive/Work");
  expect(own.webContents.send).toHaveBeenCalledExactlyOnceWith("vault://fs", {
    type: "renamed",
    from: "Work/Plan.md",
    to: "Archive/Work/Plan.md",
  });
  follow("v1", "Archive/Work/Plan.md", "Goals.md");
  expect(own.title).toMatch(/^Goals - /);
  expect(floating.webContents.send).not.toHaveBeenCalled();

  own.webContents.send.mockClear();
  sendToNoteWindows("vault://fs", {}, "/another");
  expect(own.webContents.send).not.toHaveBeenCalled();
  sendToNoteWindows("vault://fs", {}, mocks.vault.path);
  expect(own.webContents.send).toHaveBeenCalledOnce();
});
