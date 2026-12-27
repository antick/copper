import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  app,
  BrowserWindow,
  dialog,
  type IpcMainInvokeEvent,
  shell,
} from "electron";
import { wantsCapture } from "../../shared/capture";
import type { ViewerEvent } from "../../shared/viewer";
import { safeExternalUrl } from "../../src/lib/safe-url";
import { assertUnlocked } from "../native/locks";
import {
  launchFiles,
  readDocument,
  relativeAsset,
  saveDocument,
} from "../native/standalone";
import { startsInBackground } from "./background";
import { confirmBeforeUnload } from "./confirm-before-unload";
import { exportNote } from "./note-export";
import { resolvePreloadScript } from "./preload-path";
import { isPackagedApp } from "./runtime";
import { secureWindow } from "./security";
import { rendererLocation, trustedRendererUrl } from "./security-policy";
import { appState } from "./state";

export function installViewer(
  workspace: (folder?: string, issue?: string, note?: string) => void,
  capture: () => void,
  /** A link says what to show, so no other window opens. */
  linked: () => boolean = () => false,
) {
  let win: BrowserWindow | undefined;
  let ready = false;
  let location = "";
  const files = new Map<string, string>();
  const watches = new Map<string, () => void>();
  const pending: string[] = [];
  function send(event: ViewerEvent) {
    win?.webContents.send("viewer:file", event);
  }
  function forget(id: string) {
    const file = files.get(id),
      listener = watches.get(id);
    if (file && listener) fs.unwatchFile(file, listener);
    files.delete(id);
    watches.delete(id);
  }
  function open(file: string, anchor?: string) {
    if (!ready) {
      pending.push(file);
      return;
    }
    try {
      const canonical = fs.realpathSync(file);
      const doc = readDocument(canonical);
      const id = createHash("sha256").update(canonical).digest("hex");
      if (!files.has(id)) {
        files.set(id, canonical);
        const name = doc.name;
        const refresh = () => {
          if (!files.has(id)) return;
          try {
            send({ file: { id, ...readDocument(canonical) }, refresh: true });
          } catch {
            send({
              error: `${name} is unavailable. The last copy is still open.`,
            });
          }
        };
        watches.set(id, refresh);
        fs.watchFile(canonical, { interval: 650, persistent: false }, refresh);
      }
      send({ file: { id, ...doc }, anchor });
    } catch (error) {
      send({ error: String(error) });
    }
  }
  function launch(paths: string[]) {
    if (!paths.length) {
      workspace();
      return;
    }
    if (!win) {
      const dev = isPackagedApp()
        ? undefined
        : process.env.ELECTRON_RENDERER_URL;
      location = rendererLocation(import.meta.dirname, dev);
      win = new BrowserWindow({
        width: 900,
        height: 820,
        minWidth: 400,
        minHeight: 340,
        autoHideMenuBar: true,
        webPreferences: {
          partition: "persist:copper-reader",
          additionalArguments: ["--copper-viewer"],
          preload: resolvePreloadScript(import.meta.dirname),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          devTools: !isPackagedApp(),
        },
      });
      secureWindow(win, location, dev, true);
      confirmBeforeUnload(win);
      win.webContents.on("did-start-loading", () => {
        ready = false;
      });
      win.on("closed", () => {
        for (const id of files.keys()) forget(id);
        ready = false;
        win = undefined;
      });
      void win.loadURL(location);
    }
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    for (const file of paths) open(file);
  }
  async function invoke(e: IpcMainInvokeEvent, args: Record<string, unknown>) {
    const { action, id = "", value = "", hash = "" } = args;
    if (
      typeof id !== "string" ||
      typeof value !== "string" ||
      typeof hash !== "string"
    )
      throw Error("Invalid document arguments");
    if (
      !win ||
      e.sender !== win.webContents ||
      e.senderFrame !== e.sender.mainFrame ||
      !trustedRendererUrl(e.sender.mainFrame.url, location)
    )
      throw Error("Invalid viewer");
    if (action === "ready") {
      ready = true;
      for (const file of [...files.values(), ...pending.splice(0)]) open(file);
      return;
    }
    if (action === "pick") {
      const result = await dialog.showOpenDialog(win, {
        properties: ["openFile", "multiSelections"],
        filters: [{ name: "Markdown", extensions: ["md", "markdown"] }],
      });
      for (const file of result.filePaths) open(file);
      return;
    }
    if (
      action === "drop" &&
      typeof value === "string" &&
      path.isAbsolute(value)
    ) {
      open(value);
      return;
    }
    if (
      action === "external" &&
      typeof value === "string" &&
      safeExternalUrl(value)
    )
      return shell.openExternal(value);
    const file = files.get(id);
    if (!file) throw Error("File is no longer open");
    switch (action) {
      case "close":
        forget(id);
        return;
      case "reload":
        return JSON.stringify(readDocument(file));
      case "save":
        return saveDocument(file, hash, value).hash;
      case "image":
        return relativeAsset(file, value, true);
      case "export":
        // `value` is the standalone HTML the viewer built; `hash` names the format.
        if (hash !== "pdf" && hash !== "html")
          throw Error("Choose PDF or HTML");
        return exportNote(e.sender, {
          format: hash,
          name: path.basename(file).replace(/\.(md|markdown)$/i, ""),
          html: value,
        });
      case "link":
        open(relativeAsset(file, value, false), value.split("#")[1]);
        return;
      case "reveal":
        shell.showItemInFolder(file);
        return;
      case "workspace": {
        const folder =
          appState.vaults
            ?.listRecent()
            .filter((v) => file.startsWith(v.path + path.sep))
            .sort((a, b) => b.path.length - a.path.length)[0]?.path ??
          path.dirname(file);
        if (
          dialog.showMessageBoxSync(win, {
            message: "Open this folder as a Vault?",
            detail: folder,
            buttons: ["Cancel", "Open Vault"],
            cancelId: 0,
          }) === 1
        )
          workspace(
            folder,
            undefined,
            path.relative(folder, file).split(path.sep).join("/"),
          );
        return;
      }
      case "issue":
      case "copy": {
        const result = await dialog.showOpenDialog(win, {
          title: "Choose destination Vault",
          properties: ["openDirectory"],
        });
        const folder = result.filePaths[0];
        if (!folder) return;
        if (action === "copy") {
          const copy = path.join(folder, path.basename(file));
          assertUnlocked(copy);
          fs.writeFileSync(copy, readDocument(file).text, {
            flag: "wx",
            mode: 0o600,
          });
        } else if (typeof value !== "string" || !value.trim())
          throw Error("Select text first");
        workspace(
          folder,
          action === "issue" ? value : undefined,
          action === "copy" ? path.basename(file) : undefined,
        );
        return;
      }
      default:
        throw Error("Unknown action");
    }
  }
  const initial = launchFiles(
    process.argv.slice(process.defaultApp ? 2 : 1),
    process.cwd(),
  );
  let started = false;
  let capturing = wantsCapture(process.argv);
  app.on("open-file", (event, file) => {
    event.preventDefault();
    if (started) launch([file]);
    else initial.push(file);
  });
  app.on("second-instance", (_, args, cwd, data) => {
    if ((data as { link?: string } | undefined)?.link) return;
    const paths = launchFiles(args.slice(1), cwd);
    if (!started) {
      initial.push(...paths);
      capturing ||= wantsCapture(args);
      return;
    }
    if (wantsCapture(args)) capture();
    if (paths.length || !wantsCapture(args)) launch(paths);
  });
  app.on("activate", () => {
    if (started && !win) workspace();
  });
  return {
    invoke,
    start: () => {
      started = true;
      // Capturing alone opens only its small window, and Copper quits after it.
      if (capturing) capture();
      // Copper that starts with the computer waits for the floating note.
      const waiting = startsInBackground(process.argv);
      if (initial.length || !(capturing || waiting || linked()))
        launch([...new Set(initial)]);
    },
  };
}
