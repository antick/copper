import {
  BrowserWindow,
  globalShortcut,
  Menu,
  Notification,
  nativeImage,
  Tray,
  type WebContents,
} from "electron";
import { brandIconPath } from "./brand";
import { resolvePreloadScript } from "./preload-path";
import { isPackagedApp } from "./runtime";
import { rendererLocation } from "./security-policy";

const key = "CommandOrControl+Alt+Shift+F";
let tray: Tray | undefined,
  mini: BrowserWindow | undefined,
  owner: WebContents | undefined;
let registered = false;
let display:
  | { label: string; clock: string; action: string; theme: string }
  | undefined;
function send(action: string) {
  if (owner && !owner.isDestroyed()) {
    if (action === "show") BrowserWindow.fromWebContents(owner)?.show();
    owner.send("focus:action", action);
  }
}
export function miniAction(sender: WebContents, action: unknown) {
  if (
    sender === mini?.webContents &&
    (action === "toggle" || action === "stop" || action === "show")
  )
    send(action);
}
function clear() {
  tray?.destroy();
  tray = undefined;
  mini?.destroy();
  mini = undefined;
  display = undefined;
  if (registered) globalShortcut.unregister(key);
  registered = false;
}
export function focusDesktop(
  sender: WebContents,
  args: Record<string, unknown>,
) {
  if (sender !== owner) {
    clear();
    owner = sender;
    sender.once("destroyed", () => {
      if (owner === sender) {
        clear();
        owner = undefined;
      }
    });
  }
  if (!args.active) clear();
  if (args.shortcut && !registered)
    registered = globalShortcut.register(key, () => send("toggle"));
  if (!args.shortcut && registered) {
    globalShortcut.unregister(key);
    registered = false;
  }
  if (
    (args.event === "done" || args.event === "ready") &&
    Notification.isSupported()
  ) {
    const n = new Notification({
      title: "Copper",
      body:
        typeof args.body === "string" && args.body
          ? args.body.slice(0, 200)
          : args.event === "done"
            ? "Focus session complete"
            : "Break complete",
    });
    n.on("click", () => send("show"));
    n.show();
  }
  if (args.active) {
    const label = String(args.label).slice(0, 100),
      clock = String(args.clock).slice(0, 16),
      action = args.running ? "Pause" : "Resume";
    if (args.event === "mini" && !mini) {
      const win = new BrowserWindow({
        width: 285,
        height: 115,
        useContentSize: true,
        resizable: false,
        alwaysOnTop: true,
        title: "Copper Focus",
        autoHideMenuBar: true,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          preload: resolvePreloadScript(import.meta.dirname),
          additionalArguments: ["--focus-mini"],
        },
      });
      mini = win;
      win.on("closed", () => {
        if (mini === win) mini = undefined;
      });
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      win.webContents.on("will-navigate", (event) => event.preventDefault());
      win.webContents.once("did-finish-load", () => {
        if (win === mini) win.webContents.send("focus:display", display);
      });
      const location = rendererLocation(
        import.meta.dirname,
        isPackagedApp() ? undefined : process.env.ELECTRON_RENDERER_URL,
      );
      void win.loadURL(new URL("mini.html", location).href);
    }
    display = { label, clock, action, theme: String(args.theme) };
    if (mini && !mini.webContents.isLoadingMainFrame())
      mini.webContents.send("focus:display", display);
    if (!tray) {
      const icon = nativeImage.createFromPath(brandIconPath());
      if (!icon.isEmpty())
        tray = new Tray(icon.resize({ width: 18, height: 18 }));
    }
    tray?.setToolTip(`${clock} · ${label}`);
    if (process.platform === "darwin") tray?.setTitle(clock);
    if (args.event !== "tick")
      tray?.setContextMenu(
        Menu.buildFromTemplate([
          { label, click: () => send("show") },
          { label: action, click: () => send("toggle") },
          { label: "Stop and save", click: () => send("stop") },
        ]),
      );
  }
  return !args.shortcut || registered;
}
