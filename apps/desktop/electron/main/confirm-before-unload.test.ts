import { EventEmitter } from "node:events";
import { app, type BrowserWindow, dialog } from "electron";
import { expect, it, vi } from "vitest";
import {
  confirmBeforeUnload,
  deferCloseWhileSaving,
} from "./confirm-before-unload";

vi.mock("electron", async () => ({
  app: Object.assign(new (await import("node:events")).EventEmitter(), {
    quit: vi.fn(),
  }),
  dialog: { showMessageBoxSync: vi.fn() },
}));
it.each([0, 1])(
  "allows unloading only for explicit discard (choice %i)",
  (choice) => {
    const webContents = new EventEmitter();
    const window = { webContents } as unknown as BrowserWindow;
    vi.mocked(dialog.showMessageBoxSync).mockReturnValue(choice);
    confirmBeforeUnload(window);
    const preventDefault = vi.fn();
    webContents.emit("will-prevent-unload", { preventDefault });
    expect(dialog.showMessageBoxSync).toHaveBeenCalledWith(
      window,
      expect.objectContaining({
        buttons: ["Keep editing", "Discard"],
        defaultId: 0,
        cancelId: 0,
      }),
    );
    expect(preventDefault).toHaveBeenCalledTimes(choice);
  },
);

it.each(["close", "quit"])(
  "defers %s until the main frame finishes saving",
  (action) => {
    const webContents = Object.assign(new EventEmitter(), {
      ipc: new EventEmitter(),
      mainFrame: {},
    });
    const win = Object.assign(new EventEmitter(), {
      webContents,
      isDestroyed: () => false,
      close: vi.fn(),
    });
    const event = { preventDefault: vi.fn() };
    const send = (pending: boolean, senderFrame = webContents.mainFrame) =>
      webContents.ipc.emit("focus:saving", { senderFrame }, pending);
    vi.mocked(app.quit).mockClear();
    deferCloseWhileSaving(win as unknown as BrowserWindow);
    win.emit("close", event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    send(true);
    win.emit("close", event);
    if (action === "quit") app.emit("before-quit", event);
    win.emit("close", event);
    expect(event.preventDefault).toHaveBeenCalledTimes(
      action === "quit" ? 3 : 2,
    );
    send(false, {});
    expect(win.close).not.toHaveBeenCalled();
    expect(app.quit).not.toHaveBeenCalled();
    send(false);
    send(false);
    expect(win.close).toHaveBeenCalledTimes(action === "close" ? 1 : 0);
    expect(app.quit).toHaveBeenCalledTimes(action === "quit" ? 1 : 0);
    win.emit("closed");
    expect(app.listenerCount("before-quit")).toBe(0);
  },
);

it("ends a recording before it closes, and waits for all work", () => {
  const webContents = Object.assign(new EventEmitter(), {
    ipc: new EventEmitter(),
    mainFrame: {},
    send: vi.fn(),
  });
  const win = Object.assign(new EventEmitter(), {
    webContents,
    isDestroyed: () => false,
    close: vi.fn(),
  });
  const say = (channel: string, pending: boolean) =>
    webContents.ipc.emit(
      channel,
      { senderFrame: webContents.mainFrame },
      pending,
    );
  const event = { preventDefault: vi.fn() };
  deferCloseWhileSaving(win as unknown as BrowserWindow);
  say("focus:saving", true);
  win.emit("close", event);
  expect(webContents.send).not.toHaveBeenCalled();
  say("recording:active", true);
  win.emit("close", event);
  expect(webContents.send).toHaveBeenCalledWith("recording:finish");
  say("focus:saving", false);
  expect(win.close).not.toHaveBeenCalled();
  say("recording:active", false);
  expect(win.close).toHaveBeenCalledOnce();
  // A page that is gone has nothing left to finish.
  say("recording:active", true);
  win.emit("close", event);
  webContents.emit("render-process-gone");
  expect(win.close).toHaveBeenCalledTimes(2);
  win.emit("closed");
});
