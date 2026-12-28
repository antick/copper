import fs from "node:fs";
import {
  app,
  BrowserWindow,
  globalShortcut,
  type IpcMainInvokeEvent,
} from "electron";
import {
  NOTE_MOVED_CHANNEL,
  type NoteMoved,
  type NoteWindowTarget,
  noteWindowArgument,
} from "../../shared/note-window";
import { CopperError } from "../native/errors";
import { createFile } from "../native/files/service";
import { readFloatingNote, saveFloatingNote } from "../native/floating-note";
import { resolveInVault } from "../native/path";
import { loadSettings } from "../native/settings";
import { brandIconPath } from "./brand";
import {
  confirmBeforeUnload,
  deferCloseWhileSaving,
} from "./confirm-before-unload";
import { editSelection, handleCommand, onMoved } from "./handlers";
import { APP_IDENTITY } from "./identity";
import { resolvePreloadScript } from "./preload-path";
import { hidesOnClose, otherWindows } from "./quiet-windows";
import { THIS_RUN } from "./run-id";
import { isPackagedApp } from "./runtime";
import { mainWindow, secureWindow } from "./security";
import { rendererLocation, trustedRendererUrl } from "./security-policy";
import { appState } from "./state";
import { syncWatching } from "./watch";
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
/** What the main window goes to when it opens. */
export interface WorkspacePlace {
  heading?: string;
  search?: string;
  /** Makes a note with this name. */
  create?: string;
  /** Plays the recording from here. */
  seconds?: number;
}
let showMain: (
  folder?: string,
  issue?: string,
  note?: string,
  today?: boolean,
  place?: WorkspacePlace,
) => void = () => undefined;
let location = "";
let registered = "";
let quitting = false;

const same = (a: NoteWindowTarget, b: NoteWindowTarget) =>
  a.vaultId === b.vaultId && a.path === b.path && a.float === b.float;

function titleOf({ path, float }: NoteWindowTarget): string {
  if (float) return `${APP_IDENTITY.appName} floating note`;
  const name = path.split("/").at(-1) ?? path;
  return `${name.replace(/\.(md|markdown)$/i, "")} - ${APP_IDENTITY.appName}`;
}

/** Opens a note in a window of its own, or shows the one that has it. */
export function openNoteWindow(
  target: NoteWindowTarget,
  /** Runs when people can see the window. */
  shown: () => void = () => undefined,
): void {
  const vault = appState.vaults?.get(target.vaultId);
  if (!vault) throw CopperError.notFound("Vault is not open");
  if (!fs.existsSync(resolveInVault(vault.path, target.path)))
    throw CopperError.notFound("The note no longer exists");
  const known = [...windows].find(([, shown]) => same(shown, target))?.[0];
  if (known) {
    if (known.isMinimized()) known.restore();
    known.show();
    known.focus();
    shown();
    return;
  }
  const developmentUrl = isPackagedApp()
    ? undefined
    : process.env.ELECTRON_RENDERER_URL;
  location = rendererLocation(import.meta.dirname, developmentUrl);
  const window = new BrowserWindow({
    title: titleOf(target),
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
      additionalArguments: [noteWindowArgument(target), THIS_RUN],
      preload: resolvePreloadScript(import.meta.dirname),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !isPackagedApp(),
    },
  });
  windows.set(window, target);
  syncWatching();
  if (target.float && process.platform === "darwin")
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  pinWindowTitle(window, () => titleOf(target));
  deferCloseWhileSaving(window);
  confirmBeforeUnload(window);
  secureWindow(window, location, developmentUrl, true);
  window.on("close", (event) => {
    // A floating note only hides, so that it is there again at once.
    if (
      !target.float ||
      quitting ||
      replaced.has(window) ||
      !otherWindows(window)
    )
      return;
    event.preventDefault();
    window.hide();
  });
  if (target.float) hidesOnClose(window);
  window.on("closed", () => {
    windows.delete(window);
    syncWatching();
  });
  window.once("ready-to-show", () => {
    window.show();
    shown();
  });
  void window.loadURL(location);
}

/** The note that floats: the one chosen last, or one made for it. */
function floatingTarget(): NoteWindowTarget {
  const chosen = readFloatingNote(appState.configDir);
  if (chosen)
    try {
      const { vault: root, path } = chosen;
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

/** The floating note that was asked for last. An earlier one can still load. */
let newest: NoteWindowTarget | undefined;
const replaced = new WeakSet<BrowserWindow>();

/**
 * Shows a floating note in place of the others. They close when it can be seen,
 * because Copper ends with its last visible window.
 */
function openFloating(target: NoteWindowTarget): void {
  newest = target;
  openNoteWindow(target, () => {
    if (newest !== target) return;
    for (const [window, other] of windows)
      if (other.float && !same(other, target)) {
        // Closing lets the page give back what it has not saved.
        replaced.add(window);
        window.close();
      }
  });
}

export function toggleFloatingNote(): void {
  const shown = [...windows].find(([, target]) => target.float)?.[0];
  if (shown?.isVisible() && shown.isFocused()) {
    shown.hide();
    return;
  }
  try {
    openFloating(floatingTarget());
  } catch {
    // Without a Vault there is no note. The main window helps to open one.
    showMain();
  }
}

/** Makes a note the one that floats and shows it. */
export function floatNote(vaultId: string, path: string): void {
  const vault = appState.vaults?.get(vaultId);
  if (!vault) throw CopperError.notFound("Vault is not open");
  saveFloatingNote(appState.configDir, { vault: vault.path, path });
  openFloating({ vaultId, path, float: true });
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
    const { action, path, text, seconds } = args as {
      action: string;
      path?: string;
      text?: string;
      seconds?: number;
    };
    const root = appState.vaults?.get(target.vaultId)?.path;
    if (action === "close") window.close();
    else if (action === "pin") window.setAlwaysOnTop(!window.isAlwaysOnTop());
    else if (action === "main") {
      showMain(root, undefined, path ?? target.path, false, { seconds });
      if (!path && !target.float) window.close();
    } else if ((action === "search" || action === "create") && text)
      showMain(root, undefined, undefined, false, { [action]: text });
    return window.isDestroyed() ? false : window.isAlwaysOnTop();
  }
  if (command === "edit_selection") return editSelection(event.sender, args);
  if (
    MAIN_ONLY.has(command) ||
    (typeof args.vaultId === "string" && args.vaultId !== target.vaultId)
  )
    throw CopperError.invalid("This window can’t do that");
  const result = await handleCommand(command, args);
  // Its tabs and favorites follow. The note window moves the comments.
  if (command === "archive_file")
    mainWindow()?.webContents.send(NOTE_MOVED_CHANNEL, {
      vaultId: target.vaultId,
      from: String(args.path),
      to: String(result),
    } satisfies NoteMoved);
  return result;
}

function rootOf({ vaultId }: NoteWindowTarget): string | undefined {
  try {
    return appState.vaults?.get(vaultId).path;
  } catch {
    // Its Vault is closed.
    return undefined;
  }
}
export const noteWindowRoots = (): string[] =>
  [...windows.values()].flatMap((target) => rootOf(target) ?? []);

/** Tells all note windows something, or only those of one Vault. */
export function sendToNoteWindows(
  channel: string,
  payload: unknown,
  root?: string,
): void {
  for (const [window, target] of windows)
    if (!window.isDestroyed() && (!root || rootOf(target) === root))
      window.webContents.send(channel, payload);
}

/** Note windows go with their note, also when its folder moves. */
function followMoved(vaultId: string, from: string, to: string): void {
  for (const [window, target] of windows) {
    const { path } = target;
    if (
      window.isDestroyed() ||
      target.vaultId !== vaultId ||
      (path !== from && !path.startsWith(`${from}/`))
    )
      continue;
    target.path = to + path.slice(from.length);
    window.setTitle(titleOf(target));
    window.webContents.send("vault://fs", {
      type: "renamed",
      from: path,
      to: target.path,
    });
  }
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
  onMoved(followMoved);
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => {
    if (registered) globalShortcut.unregister(registered);
  });
  syncFloatingShortcut();
}
