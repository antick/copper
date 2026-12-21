import { type BrowserWindow, dialog } from "electron";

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
