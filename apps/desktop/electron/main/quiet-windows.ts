/** Small windows that hide instead of closing, so that they are back at once. */
import { app, BrowserWindow } from "electron";

const quiet = new Set<BrowserWindow>();
let staysOpen = false;

export function hidesOnClose(window: BrowserWindow): void {
  quiet.add(window);
  window.on("closed", () => quiet.delete(window));
}

/** Whether Copper has a window besides this one that people can see. */
export const otherWindows = (window?: BrowserWindow): boolean =>
  BrowserWindow.getAllWindows().some(
    (other) =>
      other !== window &&
      !other.isDestroyed() &&
      !(quiet.has(other) && !other.isVisible()),
  );

/** Hidden windows would keep Copper running after its last real one closed. */
export function releaseHidden(): void {
  if (process.platform === "darwin" || staysOpen || otherWindows()) return;
  for (const window of [...quiet]) if (!window.isDestroyed()) window.destroy();
}

/** With a sign in the tray, hidden windows may wait for their shortcut. */
export function keepHidden(): void {
  staysOpen = true;
}

export function installQuietWindows(): void {
  app.on("browser-window-created", (_event, window) => {
    window.on("closed", releaseHidden);
  });
}
