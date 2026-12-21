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

const key = "CommandOrControl+Alt+Shift+F";
let tray: Tray | undefined,
  mini: BrowserWindow | undefined,
  owner: WebContents | undefined;
let registered = false;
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
  if (registered) globalShortcut.unregister(key);
  registered = false;
}
const miniPage = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>
:root{color-scheme:light dark;--ink:light-dark(#27231f,#f4f4f5);--accent:light-dark(#8f4f36,#60a5fa);--paper:light-dark(#fffdf9,#18181b)}
body{font:13px system-ui;background:var(--paper);color:var(--ink);margin:14px 16px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;app-region:drag}
button{font:inherit;font-weight:500;color:inherit;app-region:no-drag;border:0;border-radius:6px;height:30px;cursor:pointer;background:light-dark(#f3efe8,#29292d);padding:0 10px}
#label{width:100%;padding:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left;background:transparent}
#toggle{width:76px;background:var(--accent);color:var(--paper)}
button:hover{filter:brightness(.92)}
#label:hover{color:var(--accent)}
b{font-size:25px;letter-spacing:-.04em;font-weight:550;margin-right:auto;font-variant-numeric:tabular-nums}
</style><button id="label">Focus</button><b></b><button id="toggle">Pause</button><button id="stop">Stop</button>`;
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
      body: args.event === "done" ? "Focus session complete" : "Break complete",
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
          preload: resolvePreloadScript(__dirname),
          additionalArguments: ["--focus-mini"],
        },
      });
      mini = win;
      win.on("closed", () => {
        if (mini === win) mini = undefined;
      });
      win.webContents.once("did-finish-load", () =>
        win.webContents.send("focus:display", { label, clock, action }),
      );
      void win.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(miniPage)}`,
      );
    }
    mini?.webContents.send("focus:display", { label, clock, action });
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
