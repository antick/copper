import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  type IpcMainInvokeEvent,
} from "electron";
import {
  CAPTURE_FLAG,
  CAPTURE_SHOW_CHANNEL,
  type CaptureShortcutState,
  type CaptureState,
} from "../../shared/capture";
import { CopperError } from "../native/errors";
import { loadSettings } from "../native/settings";
import { brandIconPath } from "./brand";
import { handleCommand } from "./handlers";
import { APP_IDENTITY } from "./identity";
import { resolvePreloadScript } from "./preload-path";
import { isPackagedApp } from "./runtime";
import { secureWindow } from "./security";
import { rendererLocation, trustedRendererUrl } from "./security-policy";
import { appState } from "./state";
import { pinWindowTitle } from "./window-title";

/** What the capture editor needs. Nothing here can change an existing note. */
const VAULT_COMMANDS = new Set([
  "binary_file_metadata",
  "capture_note",
  "create_issue",
  "create_journal_entry",
  "read_binary_file",
  "save_pasted_image",
  "suggest_links",
]);

const TITLE = `${APP_IDENTITY.appName} quick capture`;

let win: BrowserWindow | undefined;
let location = "";
let vault: CaptureState["vault"] = null;
let openMain: () => void = () => undefined;
let quitting = false;
let registered = "";
/** Copied text the window was given, so it does not come back by itself. */
let given = "";

const MAX_COPIED = 500_000;
/** Marks that password managers put on what they copy. */
const HIDDEN_MARKS = [
  "org.nspasteboard.ConcealedType",
  "org.nspasteboard.TransientType",
  "x-kde-passwordManagerHint",
];

/** Some desktops let only the window with the focus read the clipboard. */
async function focused(): Promise<void> {
  const window = win;
  if (!window || window.isFocused()) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 1500);
    window.once("focus", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function copiedText(start: boolean): Promise<string> {
  if (start && !loadSettings(appState.configDir).captureCopiedText) return "";
  await focused();
  if (start) {
    const marked = await Promise.all(
      HIDDEN_MARKS.map((mark) =>
        clipboard.has(`electron application/osclipboard;format="${mark}"`),
      ),
    );
    if (marked.includes(true)) return "";
  }
  const text = (await clipboard.readText()).replaceAll("\r\n", "\n").trim();
  if (text.length > MAX_COPIED) {
    if (start) return "";
    throw CopperError.invalid("The copied text is too long");
  }
  if (start && text === given) return "";
  given = text;
  return text;
}

function otherWindows(): boolean {
  return BrowserWindow.getAllWindows().some(
    (window) => window !== win && !window.isDestroyed(),
  );
}

/** A hidden window would keep Copper running after its last real one closed. */
function releaseIfAlone(): void {
  if (process.platform === "darwin" || !win || win.isVisible()) return;
  if (!otherWindows()) win.destroy();
}

function createWindow(): BrowserWindow {
  const developmentUrl = isPackagedApp()
    ? undefined
    : process.env.ELECTRON_RENDERER_URL;
  location = rendererLocation(import.meta.dirname, developmentUrl);
  const window = new BrowserWindow({
    title: TITLE,
    icon: brandIconPath(),
    width: 560,
    height: 260,
    useContentSize: true,
    // Tiling desktops float a window that has one size.
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    center: true,
    show: false,
    frame: false,
    // A macOS panel takes the keyboard without bringing Copper forward.
    ...(process.platform === "darwin" ? { type: "panel" } : {}),
    webPreferences: {
      partition: "persist:copper-capture",
      additionalArguments: ["--copper-capture"],
      preload: resolvePreloadScript(import.meta.dirname),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !isPackagedApp(),
    },
  });
  // Desktops can place the window by its title, so the page must not change it.
  pinWindowTitle(window, TITLE);
  secureWindow(window, location, developmentUrl, true);
  window.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    hide();
  });
  window.on("closed", () => {
    if (win === window) win = undefined;
  });
  window.once("ready-to-show", () => {
    if (win === window) window.show();
  });
  void window.loadURL(location);
  return window;
}

function hide(): void {
  win?.hide();
  releaseIfAlone();
}

function captureState(): CaptureState {
  const info = appState.vaults?.forCapture();
  vault = info ? { id: info.id, name: info.name } : null;
  return { vault };
}

export function openCapture(): void {
  if (!win) {
    win = createWindow();
    return;
  }
  win.webContents.send(CAPTURE_SHOW_CHANNEL, {
    ...captureState(),
    open: win.isVisible(),
  } satisfies CaptureState);
  win.show();
  win.focus();
}

export function isCaptureSender(event: IpcMainInvokeEvent): boolean {
  return Boolean(win && event.sender === win.webContents);
}

export async function captureInvoke(
  event: IpcMainInvokeEvent,
  command: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  if (
    !event.senderFrame ||
    event.senderFrame !== event.sender.mainFrame ||
    !trustedRendererUrl(event.senderFrame.url, location)
  )
    throw new Error("Untrusted capture sender");
  if (command === "capture_state") return captureState();
  if (command === "capture_copied_text") return copiedText(args.start === true);
  if (command === "capture_close") {
    hide();
    return null;
  }
  if (command === "capture_open_main") {
    openMain();
    hide();
    return null;
  }
  if (command === "load_settings" || command === "app_info")
    return handleCommand(command, args);
  if (!VAULT_COMMANDS.has(command) || !vault || args.vaultId !== vault.id)
    throw CopperError.invalid("The capture window can’t do that");
  return handleCommand(command, args);
}

/** Matches the shortcut to the settings. Runs at the start and on each save. */
export function syncCaptureShortcut(): void {
  const wanted = loadSettings(appState.configDir).captureShortcut;
  if (wanted === registered) return;
  if (registered) globalShortcut.unregister(registered);
  registered = "";
  if (!wanted) return;
  try {
    if (globalShortcut.register(wanted, openCapture)) registered = wanted;
  } catch {
    // Settings say that the shortcut is not available.
  }
}

/** Quotes a path so a shell or a desktop's key settings read it as one word. */
function quoted(path: string): string {
  return /^[\w./:\\@-]+$/.test(path) ? path : `"${path}"`;
}

export function captureShortcut(): CaptureShortcutState {
  // An AppImage runs from a folder that is new each time.
  const program = [process.env.APPIMAGE ?? process.execPath];
  if (!app.isPackaged) program.push(app.getAppPath());
  return {
    registered: Boolean(registered),
    command: [...program.map(quoted), CAPTURE_FLAG].join(" "),
  };
}

export function installCapture(showMain: () => void): void {
  openMain = showMain;
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => {
    if (registered) globalShortcut.unregister(registered);
  });
  app.on("browser-window-created", (_event, window) => {
    // This runs while the window is being made, before `win` is set to it.
    window.on("closed", () => {
      if (window !== win) releaseIfAlone();
    });
  });
  syncCaptureShortcut();
}
