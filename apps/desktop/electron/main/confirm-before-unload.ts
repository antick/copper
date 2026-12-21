import { app, type BrowserWindow, dialog } from "electron";

export function confirmBeforeUnload(window: BrowserWindow) {
  window.webContents.on("will-prevent-unload", (event) => {
    const choice = dialog.showMessageBoxSync(window, {
      message: "Discard unsaved changes?",
      buttons: ["Keep editing", "Discard"],
      defaultId: 0,
      cancelId: 0,
    });
    // Electron treats cancelling this event as overriding the renderer's veto.
    if (choice === 1) event.preventDefault();
  });
}

// Electron cannot await a promise inside will-prevent-unload. Pause the original
// request first, then retry it through the normal unload checks after the queue drains.
export function deferCloseWhileSaving(window: BrowserWindow) {
  const contents = window.webContents;
  let saving = false;
  let deferred: "close" | "quit" | undefined;

  function settled() {
    saving = false;
    const action = deferred;
    deferred = undefined;
    if (window.isDestroyed()) return;
    if (action === "quit") app.quit();
    else if (action === "close") window.close();
  }

  contents.ipc.on("focus:saving", (event, pending: unknown) => {
    if (event.senderFrame !== contents.mainFrame) return;
    if (pending === true) saving = true;
    else if (pending === false) settled();
  });
  contents.on("render-process-gone", settled);
  contents.on("did-navigate", settled);
  window.on("close", (event) => {
    if (!saving) return;
    event.preventDefault();
    deferred ??= "close";
  });
  function beforeQuit(event: Electron.Event) {
    if (!saving) return;
    event.preventDefault();
    deferred = "quit";
  }
  app.on("before-quit", beforeQuit);
  window.once("closed", () => app.removeListener("before-quit", beforeQuit));
}
