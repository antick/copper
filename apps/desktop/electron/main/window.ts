import { BrowserWindow, screen } from "electron";
import {
  TRAFFIC_LIGHT_X,
  TRAFFIC_LIGHT_Y,
  WINDOW_MIN_HEIGHT,
  WINDOW_MIN_WIDTH,
} from "../native/constants";
import { brandIconPath } from "./brand";
import {
  confirmBeforeUnload,
  deferCloseWhileSaving,
} from "./confirm-before-unload";
import { APP_IDENTITY } from "./identity";
import { resolvePreloadScript } from "./preload-path";
import { THIS_RUN } from "./run-id";
import { isPackagedApp } from "./runtime";
import { secureWindow } from "./security";
import { rendererLocation } from "./security-policy";
import { syncSpellChecker } from "./spelling";
import { keepWindowState, loadWindowState } from "./window-state";
import { pinWindowTitle } from "./window-title";

export function createMainWindow(): BrowserWindow {
  const isMac = process.platform === "darwin";
  const preload = resolvePreloadScript(import.meta.dirname);
  const { maximized, ...bounds } = loadWindowState(
    screen.getAllDisplays().map(({ workArea }) => workArea),
  );
  const window = new BrowserWindow({
    title: APP_IDENTITY.appName,
    icon: brandIconPath(),
    ...bounds,
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    show: false,
    titleBarStyle: isMac ? "hiddenInset" : "hidden",
    trafficLightPosition: { x: TRAFFIC_LIGHT_X, y: TRAFFIC_LIGHT_Y },
    backgroundColor: "#f7f4ef",
    webPreferences: {
      additionalArguments: [THIS_RUN],
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !isPackagedApp(),
    },
  });
  if (maximized) window.maximize();
  keepWindowState(window);
  deferCloseWhileSaving(window);
  confirmBeforeUnload(window);
  pinWindowTitle(window, APP_IDENTITY.appName);
  const developmentUrl = !isPackagedApp()
    ? process.env.ELECTRON_RENDERER_URL
    : undefined;
  const location = rendererLocation(import.meta.dirname, developmentUrl);
  secureWindow(window, location, developmentUrl);
  syncSpellChecker(window.webContents.session);
  window.webContents.on("preload-error", (_event, preloadPath, error) => {
    console.error(`Copper preload failed (${preloadPath}):`, error);
  });
  if (isMac) {
    window.on("resized", () => window.webContents.invalidate());
  }
  window.webContents.on("did-finish-load", () => {
    void window.webContents
      .executeJavaScript("Boolean(window.copperDesktop)")
      .then((attached) => {
        if (!attached) {
          console.error("Copper desktop bridge is missing after load");
        }
      })
      .catch((error) => {
        console.error("Copper desktop bridge check failed:", error);
      });
  });

  window.once("ready-to-show", () => {
    window.show();
  });

  void window.loadURL(location);

  return window;
}
