import type { BrowserWindow } from "electron";

/** Keeps the page from changing the title. A function can give a new one. */
export function pinWindowTitle(
  window: BrowserWindow,
  title: string | (() => string),
): void {
  window.webContents.on("page-title-updated", (event) => {
    event.preventDefault();
    window.setTitle(typeof title === "string" ? title : title());
  });
}
