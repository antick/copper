import chokidar, { type FSWatcher } from "chokidar";
import type { BrowserWindow } from "electron";
import { WATCHER_COALESCE_MS } from "../native/constants";
import { type FileSystemEvent, normalizeWatchPath } from "../native/watcher";

interface Watch {
  watcher: FSWatcher;
  pending: Map<string, FileSystemEvent>;
  timer?: NodeJS.Timeout;
}
/** Watched Vaults by their folder. */
const watches = new Map<string, Watch>();
/** The Vault of the main window. */
let shown: string | undefined;
let mainWindow: BrowserWindow | null = null;

/** Note windows hear of changes in their own Vault. */
interface Others {
  send: (channel: string, payload: unknown, root: string) => void;
  /** Vaults that they show notes of. */
  roots: () => string[];
}
let others: Others = { send: () => undefined, roots: () => [] };
export function alsoWatchFor(windows: Others): void {
  others = windows;
}

export function setWatchWindow(window: BrowserWindow | null): void {
  mainWindow = window;
}

function stop(root: string): void {
  const watch = watches.get(root);
  if (!watch) return;
  watches.delete(root);
  clearTimeout(watch.timer);
  void watch.watcher.close();
}

/** Watches the Vaults that windows show, and no others. */
export function syncWatching(): void {
  const wanted = new Set([...(shown ? [shown] : []), ...others.roots()]);
  for (const root of [...watches.keys()]) if (!wanted.has(root)) stop(root);
  for (const root of wanted) if (!watches.has(root)) start(root);
}

/** Stops hearing of the Vault in the main window, for all windows. */
export function stopVaultWatcher(): void {
  if (shown) stop(shown);
  shown = undefined;
}

/** Watches the Vault that the main window shows from now on. */
export function watchVault(root: string): void {
  shown = root;
  syncWatching();
}

function start(root: string): void {
  const watcher = chokidar.watch(root, {
    ignoreInitial: true,
    ignored: (watchPath) =>
      watchPath !== root && !normalizeWatchPath(root, watchPath, "modified"),
  });
  const watch: Watch = { watcher, pending: new Map() };
  watches.set(root, watch);
  const flush = () => {
    const events = [...watch.pending.values()];
    watch.pending.clear();
    for (const payload of events) {
      if (root === shown) mainWindow?.webContents.send("vault://fs", payload);
      others.send("vault://fs", payload, root);
    }
  };
  const emit =
    (type: "created" | "modified" | "removed") => (filePath: string) => {
      const event = normalizeWatchPath(root, filePath, type);
      if (!event || watches.get(root) !== watch) return;
      watch.pending.set("path" in event ? event.path : event.to, event);
      clearTimeout(watch.timer);
      watch.timer = setTimeout(flush, WATCHER_COALESCE_MS);
    };
  watcher.on("add", emit("created"));
  watcher.on("change", emit("modified"));
  watcher.on("unlink", emit("removed"));
  watcher.on("addDir", emit("created"));
  watcher.on("unlinkDir", emit("removed"));
}
