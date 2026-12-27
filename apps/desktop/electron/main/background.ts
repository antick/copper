/** Starting with the computer, and hiding windows from screen sharing. */
import fs from "node:fs";
import path from "node:path";
import { app, BrowserWindow, Menu, nativeImage, Tray } from "electron";
import { BACKGROUND_FLAG } from "../../shared/note-window";
import { desktopEntry } from "../native/autostart";
import { loadSettings } from "../native/settings";
import { brandIconPath } from "./brand";
import { APP_IDENTITY } from "./identity";
import { toggleFloatingNote } from "./note-window";
import { keepHidden } from "./quiet-windows";
import { recentItems } from "./recent-notes";
import { isPackagedApp } from "./runtime";
import { appState } from "./state";

let tray: Tray | undefined;

/**
 * Whether the computer started Copper, so that no window opens. macOS gives no
 * arguments to login items and only says it once the app is ready.
 */
export const startsInBackground = (
  args: readonly string[],
  platform = process.platform,
): boolean =>
  args.includes(BACKGROUND_FLAG) ||
  (platform === "darwin" &&
    loadSettings(appState.configDir).startWithComputer &&
    app.getLoginItemSettings().wasOpenedAtLogin);

/** Copper keeps running without a window while its sign is in the tray. */
export const staysInBackground = () => tray !== undefined;

export function showTray(openMain: () => void): void {
  const icon = brandIconPath();
  const image = icon
    ? nativeImage.createFromPath(icon)
    : nativeImage.createEmpty();
  tray = new Tray(image.resize({ width: 18, height: 18 }));
  tray.setToolTip(APP_IDENTITY.appName);
  keepHidden();
  openWindow = openMain;
  refreshTray();
  tray.on("click", openMain);
}

let openWindow: () => void = () => undefined;
/** The menu of the tray has the notes that were open last. */
export function refreshTray(): void {
  const notes = recentItems();
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Open ${APP_IDENTITY.appName}`, click: openWindow },
      { label: "Show floating note", click: toggleFloatingNote },
      { type: "separator" },
      ...(notes.length ? [...notes, { type: "separator" } as const] : []),
      { label: "Quit", click: () => app.quit() },
    ]),
  );
}

const autostartFile = () =>
  path.join(app.getPath("appData"), "autostart", "copper.desktop");

/** Matches the login items of the system to the setting. */
function syncLogin(on: boolean): void {
  // A development copy must not start with the computer.
  if (!isPackagedApp()) return;
  if (process.platform === "linux") {
    const file = autostartFile();
    if (!on) fs.rmSync(file, { force: true });
    else {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(
        file,
        desktopEntry(process.env.APPIMAGE ?? process.execPath),
      );
    }
    return;
  }
  app.setLoginItemSettings({ openAtLogin: on, args: [BACKGROUND_FLAG] });
}

let login: boolean | undefined;
/** Runs at the start and on each save of the settings. */
export function syncBackground(): void {
  const { startWithComputer, hideFromCapture } = loadSettings(
    appState.configDir,
  );
  for (const window of BrowserWindow.getAllWindows())
    window.setContentProtection(hideFromCapture);
  // The first run only follows a change, because the system owns its list.
  if (login !== undefined && login !== startWithComputer)
    syncLogin(startWithComputer);
  login = startWithComputer;
}

export function installBackground(): void {
  syncBackground();
  app.on("browser-window-created", (_event, window) =>
    window.setContentProtection(
      loadSettings(appState.configDir).hideFromCapture,
    ),
  );
}
