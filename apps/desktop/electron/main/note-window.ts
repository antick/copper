import fs from "node:fs";
import {
  app,
  BrowserWindow,
  globalShortcut,
  type IpcMainInvokeEvent,
} from "electron";
import {
  type NoteWindowTarget,
  noteWindowArgument,
} from "../../shared/note-window";
import { CopperError } from "../native/errors";
import { createFile } from "../native/files/service";
import { resolveInVault } from "../native/path";
import { loadSettings, saveSettings } from "../native/settings";
import { brandIconPath } from "./brand";
import {
  confirmBeforeUnload,
  deferCloseWhileSaving,
} from "./confirm-before-unload";
import { editSelection, handleCommand } from "./handlers";
import { APP_IDENTITY } from "./identity";
import { resolvePreloadScript } from "./preload-path";
import { isPackagedApp } from "./runtime";
import { secureWindow } from "./security";
import { rendererLocation, trustedRendererUrl } from "./security-policy";
import { appState } from "./state";
import { pinWindowTitle } from "./window-title";

const FLOATING_NOTE = "Floating note.md";
/** Things that belong to the main window. */
const MAIN_ONLY = new Set([
  "open_vault",
  "close_vault",
  "pick_vault_folder",
  "save_session",
  "save_settings",
  "import_settings",
  "stay_on_top",
]);

const windows = new Map<BrowserWindow, NoteWindowTarget>();
let showMain: (folder?: string, issue?: string, note?: string) => void = () =>
  undefined;
let location = "";
let registered = "";
let quitting = false;

const same = (a: NoteWindowTarget, b: NoteWindowTarget) =>
  a.vaultId === b.vaultId && a.path === b.path && a.float === b.float;

/** Opens a note in a window of its own, or shows the one that has it. */
export function openNoteWindow(target: NoteWindowTarget): void {
  const vault = appState.vaults?.get(target.vaultId);
  if (!vault) throw CopperError.notFound("Vault is not open");
  if (!fs.existsSync(resolveInVault(vault.path, target.path)))
    throw CopperError.notFound("The note no longer exists");
  const known = [...windows].find(([, shown]) => same(shown, target))?.[0];
  if (known) {
    if (known.isMinimized()) known.restore();
    known.show();
    known.focus();
    return;
  }
  const developmentUrl = isPackagedApp()
    ? undefined
    : process.env.ELECTRON_RENDERER_URL;
  location = rendererLocation(import.meta.dirname, developmentUrl);
  const name = target.path.split("/").at(-1) ?? target.path;
  const title = target.float
    ? `${APP_IDENTITY.appName} floating note`
    : `${name.replace(/\.(md|markdown)$/i, "")} - ${APP_IDENTITY.appName}`;
  const window = new BrowserWindow({
    title,
    icon: brandIconPath(),
    width: target.float ? 440 : 760,
    height: target.float ? 520 : 820,
    minWidth: 300,
    minHeight: 240,
    show: false,
    frame: false,
    ...(target.float ? { alwaysOnTop: true, skipTaskbar: true } : {}),
    ...(target.float && process.platform === "darwin" ? { type: "panel" } : {}),
    webPreferences: {
      additionalArguments: [noteWindowArgument(target)],
      preload: resolvePreloadScript(import.meta.dirname),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !isPackagedApp(),
    },
  });
  windows.set(window, target);
  if (target.float && process.platform === "darwin")
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  pinWindowTitle(window, title);
  deferCloseWhileSaving(window);
  confirmBeforeUnload(window);
  secureWindow(window, location, developmentUrl, true);
  window.on("close", (event) => {
    // A floating note only hides, so that it is there again at once.
    if (!target.float || quitting || !otherWindows(window)) return;
    event.preventDefault();
    window.hide();
  });
  window.on("closed", () => windows.delete(window));
  window.once("ready-to-show", () => window.show());
  void window.loadURL(location);
}

const otherWindows = (window: BrowserWindow) =>
  BrowserWindow.getAllWindows().some(
    (other) => other !== window && !other.isDestroyed(),
  );

/** The note that floats: the one chosen last, or one made for it. */
function floatingTarget(): NoteWindowTarget {
  const settings = loadSettings(appState.configDir);
  if (settings.floatingNote)
    try {
      const { vault: root, path } = JSON.parse(settings.floatingNote) as {
        vault: string;
        path: string;
      };
      const vault = appState.vaults?.openForWindow(root);
      if (vault && fs.existsSync(resolveInVault(vault.path, path)))
        return { vaultId: vault.id, path, float: true };
    } catch {
      // The Vault or the note is gone, so another one takes its place.
    }
  const vault = appState.vaults?.forCapture();
  if (!vault) throw CopperError.notFound("Open a Vault in Copper first");
  if (!fs.existsSync(resolveInVault(vault.path, FLOATING_NOTE)))
    createFile(vault.path, FLOATING_NOTE, "");
  return { vaultId: vault.id, path: FLOATING_NOTE, float: true };
}

export function toggleFloatingNote(): void {
  const shown = [...windows].find(([, target]) => target.float)?.[0];
  if (shown?.isVisible() && shown.isFocused()) {
    shown.hide();
    return;
  }
  try {
    const target = floatingTarget();
    for (const [window, other] of windows)
      if (other.float && !same(other, target)) window.destroy();
    openNoteWindow(target);
  } catch {
    // Without a Vault there is no note. The main window helps to open one.
    showMain();
  }
}

/** Makes a note the one that floats and shows it. */
export function floatNote(vaultId: string, path: string): void {
  const vault = appState.vaults?.get(vaultId);
  if (!vault) throw CopperError.notFound("Vault is not open");
  saveSettings(appState.configDir, {
    ...loadSettings(appState.configDir),
    floatingNote: JSON.stringify({ vault: vault.path, path }),
  });
  for (const [window, target] of windows) if (target.float) window.destroy();
  openNoteWindow({ vaultId, path, float: true });
}

const windowOf = (event: IpcMainInvokeEvent) =>
  [...windows.keys()].find(
    (window) => !window.isDestroyed() && window.webContents === event.sender,
  );
export const isNoteWindow = (event: IpcMainInvokeEvent) =>
  windowOf(event) !== undefined;

export async function noteWindowInvoke(
  event: IpcMainInvokeEvent,
  command: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const window = windowOf(event);
  const target = window && windows.get(window);
  if (
    !window ||
    !target ||
    !event.senderFrame ||
    event.senderFrame !== event.sender.mainFrame ||
    !trustedRendererUrl(event.senderFrame.url, location)
  )
    throw new Error("Untrusted note window sender");
  if (command === "note_window") {
    const { action, path } = args as { action: string; path?: string };
    if (action === "close") window.close();
    else if (action === "pin") window.setAlwaysOnTop(!window.isAlwaysOnTop());
    else if (action === "main") {
      const vault = appState.vaults?.get(target.vaultId);
      showMain(vault?.path, undefined, path ?? target.path);
      if (!path && !target.float) window.close();
    } else if (action === "moved" && path) target.path = path;
    return window.isDestroyed() ? false : window.isAlwaysOnTop();
  }
  if (command === "edit_selection") return editSelection(event.sender, args);
  if (
    MAIN_ONLY.has(command) ||
    (typeof args.vaultId === "string" && args.vaultId !== target.vaultId)
  )
    throw CopperError.invalid("This window can’t do that");
  return handleCommand(command, args);
}

/** Tells every note window about a change of files. */
export function sendToNoteWindows(channel: string, payload: unknown): void {
  for (const window of windows.keys())
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
}

/** Matches the shortcut to the settings. Runs at the start and on each save. */
export function syncFloatingShortcut(): void {
  const wanted = loadSettings(appState.configDir).floatingShortcut;
  if (wanted === registered) return;
  if (registered) globalShortcut.unregister(registered);
  registered = "";
  if (!wanted) return;
  try {
    if (globalShortcut.register(wanted, toggleFloatingNote))
      registered = wanted;
  } catch {
    // Settings say that the shortcut is not available.
  }
}
export const floatingShortcutWorks = () => Boolean(registered);

export function installNoteWindows(show: typeof showMain): void {
  showMain = show;
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => {
    if (registered) globalShortcut.unregister(registered);
  });
  syncFloatingShortcut();
}
