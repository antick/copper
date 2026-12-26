import { app, BrowserWindow, ipcMain } from "electron";
import type { NoteWindowTarget } from "../../shared/note-window";
import { validateInvocation } from "../../src/lib/copper/command-contract";
import { UPDATE_EVENT_CHANNEL } from "../../src/lib/updates/config";
import { toCopperError } from "../native/errors";
import { VaultManager } from "../native/vaults";
import {
  ASSISTANT_COMMANDS,
  ASSISTANT_EVENT_CHANNEL,
  handleAssistant,
  startAssistant,
} from "./assistant";
import {
  installBackground,
  showTray,
  startsInBackground,
  staysInBackground,
  syncBackground,
} from "./background";
import { applyNativeBrand, brandIconPath } from "./brand";
import {
  captureInvoke,
  captureShortcut,
  installCapture,
  isCaptureSender,
  openCapture,
  syncCaptureShortcut,
} from "./capture";
import { answerCommand } from "./command-line";
import { focusDesktop, miniAction } from "./focus";
import { handleCommand, vaultRoot } from "./handlers";
import { APP_IDENTITY, userDataPath } from "./identity";
import { allowMedia, serveMedia } from "./media";
import { installApplicationMenu } from "./menu";
import { exportNote, type NoteExportFormat } from "./note-export";
import {
  floatingShortcutWorks,
  floatNote,
  installNoteWindows,
  isNoteWindow,
  noteWindowInvoke,
  openNoteWindow,
  sendToNoteWindows,
  syncFloatingShortcut,
} from "./note-window";
import { passwordStore } from "./password-store";
import { installReminders } from "./reminders";
import { assertTrustedSender, openExternalLink } from "./security";
import { appState } from "./state";
import { terminalCommand } from "./terminal-command";
import {
  checkForUpdate,
  downloadUpdate,
  installUpdate,
  onUpdateEvent,
} from "./updater";
import { startKeepingVersions } from "./versions";
import { installViewer } from "./viewer";
import { alsoSendTo, setWatchWindow } from "./watch";
import { createMainWindow } from "./window";

app.setName(APP_IDENTITY.appName);
app.setPath(
  "userData",
  userDataPath(app.getPath("appData"), process.env.COPPER_USER_DATA_DIR),
);
const exitCode = answerCommand(app.getPath("userData"));
if (exitCode !== null) app.exit(exitCode);
allowMedia();
const keyring = passwordStore(
  process.platform,
  process.env.XDG_CURRENT_DESKTOP,
);
if (keyring && !app.commandLine.hasSwitch("password-store"))
  app.commandLine.appendSwitch("password-store", keyring);
if (process.platform === "win32") {
  app.setAppUserModelId(APP_IDENTITY.appId);
}

function readyPaths(): void {
  const userData = app.getPath("userData");
  appState.dataDir = userData;
  appState.configDir = userData;
  appState.vaults = new VaultManager(userData);
  startKeepingVersions();
  serveMedia(vaultRoot);
}

ipcMain.handle(
  "copper:invoke",
  async (event, command: string, args?: unknown) => {
    try {
      if (command === "viewer")
        return await viewer.invoke(event, validateInvocation(command, args));
      if (isCaptureSender(event))
        return await captureInvoke(
          event,
          command,
          validateInvocation(command, args),
        );
      if (isNoteWindow(event))
        return await noteWindowInvoke(
          event,
          command,
          validateInvocation(command, args),
        );
      assertTrustedSender(event);
      const payload = validateInvocation(command, args);
      if (command === "focus_desktop")
        return focusDesktop(event.sender, payload);
      if (command === "open_capture") {
        openCapture();
        return null;
      }
      if (command === "terminal_command")
        return terminalCommand(payload.action as string | undefined);
      if (command === "capture_shortcut") return captureShortcut();
      if (command === "floating_shortcut") return floatingShortcutWorks();
      if (command === "open_note_window") {
        const { vaultId, path, float } = payload as unknown as NoteWindowTarget;
        if (float) floatNote(vaultId, path);
        else openNoteWindow({ vaultId, path, float });
        return null;
      }
      if (command === "export_note")
        return await exportNote(
          event.sender,
          payload as { format: NoteExportFormat; name: string; html: string },
        );
      if (command === "check_for_update") {
        return await checkForUpdate();
      }
      if (command === "download_update") {
        await downloadUpdate();
        return null;
      }
      if (command === "install_update") {
        await installUpdate();
        return null;
      }
      if (ASSISTANT_COMMANDS.has(command))
        return await handleAssistant(command, payload);
      const result = await handleCommand(command, payload);
      if (command === "save_settings") {
        syncCaptureShortcut();
        syncFloatingShortcut();
        syncBackground();
      }
      return result;
    } catch (error) {
      const copper = toCopperError(error);
      return { __copperError: copper.toJSON() };
    }
  },
);

ipcMain.on("focus:mini", (event, action) => miniAction(event.sender, action));
ipcMain.handle("copper:open-external", openExternalLink);

let main: BrowserWindow | undefined;
const primary = exitCode === null && app.requestSingleInstanceLock();
if (!primary && exitCode === null) app.quit();
function showMain(
  folder?: string,
  issue?: string,
  note?: string,
  today?: boolean,
): void {
  if (!main || main.isDestroyed()) {
    main = createMainWindow();
    setWatchWindow(main);
  }
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
  if (folder) {
    const path = appState.vaults?.grantSelection(folder);
    const target = main.webContents;
    const send = () =>
      target.send("workspace:open", { path, issue, note, today });
    if (target.isLoadingMainFrame()) target.once("did-finish-load", send);
    else send();
  }
}
const viewer = installViewer(showMain, openCapture);
if (primary)
  app.whenReady().then(() => {
    readyPaths();
    applyNativeBrand();
    app.setAboutPanelOptions({
      applicationName: APP_IDENTITY.appName,
      applicationVersion: app.getVersion(),
      version: "",
      copyright: APP_IDENTITY.appName,
      iconPath: brandIconPath(),
    });
    installApplicationMenu();
    installCapture(() => showMain());
    installNoteWindows(showMain);
    alsoSendTo(sendToNoteWindows);
    installBackground();
    installReminders((root) => showMain(root, undefined, undefined, true));
    if (startsInBackground(process.argv)) showTray(() => showMain());
    viewer.start();
    startAssistant((event) => {
      if (main && !main.isDestroyed() && !main.webContents.isDestroyed())
        main.webContents.send(ASSISTANT_EVENT_CHANNEL, event);
    });
    onUpdateEvent((payload) => {
      for (const target of BrowserWindow.getAllWindows()) {
        if (!target.isDestroyed() && !target.webContents.isDestroyed()) {
          target.webContents.send(UPDATE_EVENT_CHANNEL, payload);
        }
      }
    });
  });

app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && !staysInBackground()) {
    app.quit();
  }
});
