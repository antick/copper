import { contextBridge, ipcRenderer, webFrame, webUtils } from "electron";
import { ASSISTANT_EVENT_CHANNEL } from "../../shared/assistant";
import { CAPTURE_SHOW_CHANNEL } from "../../shared/capture";
import { readExportArgument } from "../../shared/export-job";
import {
  NOTE_MOVED_CHANNEL,
  type NoteWindowTarget,
  readNoteWindow,
} from "../../shared/note-window";
import { readRunArgument } from "../../shared/run-id";
import { validateInvocation } from "../../src/lib/copper/command-contract";
import { safeExternalUrl } from "../../src/lib/safe-url";
import { UPDATE_EVENT_CHANNEL } from "../../src/lib/updates/config";
import { RELEASE_UPDATES } from "../../src/lib/updates/release-policy";

export type CopperDesktopApi = {
  setFocusSaving: (pending: boolean) => void;
  /** A recording that runs is saved before the window closes. */
  setRecording: (active: boolean) => void;
  packaged: boolean;
  /** This is the small quick capture window. */
  capture: boolean;
  /** The note that this window shows, when it is not the main window. */
  note?: NoteWindowTarget;
  /** The same in all windows until Copper quits. */
  run: string;
  /** An export for the terminal, in a page that nobody sees. */
  exportJob?: import("../../shared/export-job").ExportJob | null;
  updatesSupported: boolean;
  pathForFile: (file: File) => string;
  /** Corrections for a misspelled word, or null when it is fine. */
  spelling: (word: string) => string[] | null;
  invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
  on: (channel: string, handler: (payload: unknown) => void) => () => void;
  /** Opens an http(s) URL in the system browser; other URLs are ignored. */
  openExternal: (url: string) => Promise<void>;
};

const allowedSubscribe = new Set([
  "vault://fs",
  "workspace:open",
  "focus:action",
  "recording:finish",
  "settings:changed",
  NOTE_MOVED_CHANNEL,
  ASSISTANT_EVENT_CHANNEL,
  CAPTURE_SHOW_CHANNEL,
  UPDATE_EVENT_CHANNEL,
]);

const api: CopperDesktopApi = {
  setFocusSaving: (pending) => ipcRenderer.send("focus:saving", pending),
  setRecording: (active) => ipcRenderer.send("recording:active", active),
  pathForFile: (file) => webUtils.getPathForFile(file),
  spelling: (word) =>
    typeof word === "string" && webFrame.isWordMisspelled(word)
      ? webFrame.getWordSuggestions(word)
      : null,
  openExternal: async (url) => {
    const safe = safeExternalUrl(url);
    if (safe) await ipcRenderer.invoke("copper:open-external", safe);
  },
  packaged: !process.env.ELECTRON_RENDERER_URL,
  capture: process.argv.includes("--copper-capture"),
  note: readNoteWindow(process.argv),
  run: readRunArgument(process.argv),
  exportJob: readExportArgument(process.argv),
  updatesSupported:
    !process.env.ELECTRON_RENDERER_URL &&
    process.platform === "darwin" &&
    RELEASE_UPDATES.automatic,
  invoke: async (command, args) => {
    const result = await ipcRenderer.invoke(
      "copper:invoke",
      command,
      validateInvocation(command, args),
    );
    if (result && typeof result === "object" && "__copperError" in result) {
      const error = (
        result as { __copperError: { code: string; message: string } }
      ).__copperError;
      const thrown = new Error(error.message);
      (thrown as Error & { code: string }).code = error.code;
      throw thrown;
    }
    return result as never;
  },
  on: (channel, handler) => {
    if (!allowedSubscribe.has(channel)) {
      return () => undefined;
    }
    const listener = (_event: unknown, payload: unknown) => {
      handler(payload);
    };
    ipcRenderer.on(channel, listener);
    return () => {
      ipcRenderer.removeListener(channel, listener);
    };
  },
};

if (process.argv.includes("--focus-mini")) {
  window.addEventListener("DOMContentLoaded", () => {
    for (const id of ["toggle", "stop", "label"])
      document
        .getElementById(id)
        ?.addEventListener("click", () =>
          ipcRenderer.send("focus:mini", id === "label" ? "show" : id),
        );
    ipcRenderer.on("focus:display", (_, data) => {
      document.documentElement.dataset.colorTheme = data.theme;
      for (const [sel, text] of [
        ["#label", data.label],
        ["b", data.clock],
        ["#toggle", data.action],
      ]) {
        const el = document.querySelector(sel);
        if (el) el.textContent = text;
      }
    });
  });
} else if (process.argv.includes("--copper-viewer")) {
  const viewer: import("../../shared/viewer").ViewerBridge = {
    request: (action, id, value, hash) => {
      if (typeof action !== "string" || action === "drop")
        throw Error("Invalid viewer action");
      return api.invoke("viewer", { action, id, value, hash });
    },
    drop: (file) =>
      api.invoke("viewer", {
        action: "drop",
        value: webUtils.getPathForFile(file),
      }),
    subscribe: (callback) => {
      const listener = (
        _: unknown,
        event: import("../../shared/viewer").ViewerEvent,
      ) => callback(event);
      ipcRenderer.on("viewer:file", listener);
      return () => ipcRenderer.removeListener("viewer:file", listener);
    },
  };
  contextBridge.exposeInMainWorld("viewer", viewer);
} else
  contextBridge.exposeInMainWorld("copperDesktop", {
    ...api,
    // The bridge drops custom fields of an Error, so failures cross as plain
    // data and copperInvoke turns them back into an Error with its code.
    invoke: <T>(command: string, args?: Record<string, unknown>) =>
      api.invoke<T>(command, args).catch((error: Error & { code?: string }) => {
        throw { code: error.code, message: error.message };
      }),
  } satisfies CopperDesktopApi);

if (
  !process.argv.includes("--copper-viewer") &&
  !process.argv.includes("--focus-mini")
)
  window.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted || event.defaultPrevented || event.button !== 0)
        return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a[href]");
      const href = link?.getAttribute("href");
      const url = href ? safeExternalUrl(href) : undefined;
      if (!url) return;
      event.preventDefault();
      void ipcRenderer
        .invoke("copper:open-external", url)
        .catch(() => undefined);
    },
    true,
  );
