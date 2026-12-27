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

/** What can still be at work in a window, by the channel that says so. */
const WORK = ["focus:saving", "recording:active"] as const;

// Electron cannot await a promise inside will-prevent-unload. Pause the original
// request first, then retry it through the normal unload checks after the work ends.
export function deferCloseWhileSaving(window: BrowserWindow) {
  const contents = window.webContents;
  const busy = new Set<(typeof WORK)[number]>();
  let deferred: "close" | "quit" | undefined;

  function settled() {
    const action = deferred;
    deferred = undefined;
    if (window.isDestroyed()) return;
    if (action === "quit") app.quit();
    else if (action === "close") window.close();
  }
  function gone() {
    busy.clear();
    settled();
  }
  /** Saving ends by itself, but a recording has to be told. */
  function wait(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (busy.has("recording:active")) contents.send("recording:finish");
  }

  for (const channel of WORK)
    contents.ipc.on(channel, (event, pending: unknown) => {
      if (event.senderFrame !== contents.mainFrame) return;
      if (pending === true) busy.add(channel);
      else if (pending === false) {
        busy.delete(channel);
        if (!busy.size) settled();
      }
    });
  contents.on("render-process-gone", gone);
  contents.on("did-navigate", gone);
  window.on("close", (event) => {
    if (!busy.size) return;
    wait(event);
    deferred ??= "close";
  });
  function beforeQuit(event: Electron.Event) {
    if (!busy.size) return;
    wait(event);
    deferred = "quit";
  }
  app.on("before-quit", beforeQuit);
  window.once("closed", () => app.removeListener("before-quit", beforeQuit));
}
