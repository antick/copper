/** Where the main window was, kept beside the settings. */
import fs from "node:fs";
import path from "node:path";
import type { BrowserWindow, Rectangle } from "electron";
import {
  WINDOW_HEIGHT,
  WINDOW_MIN_HEIGHT,
  WINDOW_MIN_WIDTH,
  WINDOW_WIDTH,
} from "../native/constants";
import { appState } from "./state";

const file = () => path.join(appState.configDir, "window.json");
/** Enough of the window to take hold of it. */
const VISIBLE = 80;

export type WindowState = Partial<Pick<Rectangle, "x" | "y">> &
  Pick<Rectangle, "width" | "height"> & { maximized: boolean };

/** A place that is on a screen now. A screen can be gone since last time. */
export function fitWindow(
  value: unknown,
  screens: readonly Rectangle[],
): WindowState {
  const { x, y, width, height, maximized } = (value ??
    {}) as Partial<WindowState>;
  const whole = (number: unknown): number is number =>
    typeof number === "number" && Number.isInteger(number);
  const most = screens.reduce(
    (size, screen) => ({
      width: Math.max(size.width, screen.width),
      height: Math.max(size.height, screen.height),
    }),
    { width: 0, height: 0 },
  );
  const size = {
    width: whole(width)
      ? Math.max(WINDOW_MIN_WIDTH, Math.min(width, most.width || width))
      : WINDOW_WIDTH,
    height: whole(height)
      ? Math.max(WINDOW_MIN_HEIGHT, Math.min(height, most.height || height))
      : WINDOW_HEIGHT,
    maximized: maximized === true,
  };
  if (!whole(x) || !whole(y)) return size;
  const held = screens.some(
    (screen) =>
      x + size.width >= screen.x + VISIBLE &&
      x <= screen.x + screen.width - VISIBLE &&
      y >= screen.y - 10 &&
      y <= screen.y + screen.height - VISIBLE,
  );
  return held ? { x, y, ...size } : size;
}

export function loadWindowState(screens: readonly Rectangle[]): WindowState {
  try {
    return fitWindow(JSON.parse(fs.readFileSync(file(), "utf8")), screens);
  } catch {
    return fitWindow(null, screens);
  }
}

export function keepWindowState(window: BrowserWindow): void {
  let timer: NodeJS.Timeout | undefined;
  const save = () => {
    clearTimeout(timer);
    if (window.isDestroyed() || window.isMinimized()) return;
    try {
      fs.writeFileSync(
        file(),
        JSON.stringify({
          ...window.getNormalBounds(),
          maximized: window.isMaximized(),
        }),
      );
    } catch {
      // The window opens at its usual size next time.
    }
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(save, 500);
  };
  for (const event of ["resize", "move", "maximize", "unmaximize"] as const)
    window.on(event as "resize", later);
  window.on("close", save);
}
