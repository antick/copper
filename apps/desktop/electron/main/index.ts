import { app, BrowserWindow, ipcMain } from "electron";
import { validateInvocation } from "../../src/lib/copper/command-contract";
import { UPDATE_EVENT_CHANNEL } from "../../src/lib/updates/config";
import { toCopperError } from "../native/errors";
import { VaultManager } from "../native/vaults";
import { applyNativeBrand, brandIconPath } from "./brand";
import { focusDesktop, miniAction } from "./focus";
import { handleCommand } from "./handlers";
import { APP_IDENTITY, userDataPath } from "./identity";
import { installApplicationMenu } from "./menu";
import { exportNote, type NoteExportFormat } from "./note-export";
import { saveReaderPdf } from "./reader-pdf";
import { assertTrustedSender, openExternalLink } from "./security";
import { appState } from "./state";
import {
  checkForUpdate,
  downloadUpdate,
  installUpdate,
  onUpdateEvent,
} from "./updater";
import { installViewer } from "./viewer";
import { setWatchWindow } from "./watch";
import { createMainWindow } from "./window";

app.setName(APP_IDENTITY.appName);
app.setPath(
  "userData",
  userDataPath(app.getPath("appData"), process.env.COPPER_USER_DATA_DIR),
);
if (process.platform === "win32") {
  app.setAppUserModelId(APP_IDENTITY.appId);
}

function readyPaths(): void {
  const userData = app.getPath("userData");
  appState.dataDir = userData;
  appState.configDir = userData;
  appState.vaults = new VaultManager(userData);
}

ipcMain.handle(
  "copper:invoke",
  async (event, command: string, args?: unknown) => {
    try {
      if (command === "viewer")
        return await viewer.invoke(event, validateInvocation(command, args));
      assertTrustedSender(event);
      const payload = validateInvocation(command, args);
      if (command === "focus_desktop")
        return focusDesktop(event.sender, payload);
      if (command === "save_reader_pdf")
        return await saveReaderPdf(event.sender);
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
      return await handleCommand(command, payload);
    } catch (error) {
      const copper = toCopperError(error);
      return { __copperError: copper.toJSON() };
    }
  },
);

ipcMain.on("focus:mini", (event, action) => miniAction(event.sender, action));
ipcMain.handle("copper:open-external", openExternalLink);

let main: BrowserWindow | undefined;
const primary = app.requestSingleInstanceLock();
if (!primary) app.quit();
const viewer = installViewer((folder, issue, note) => {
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
    const send = () => target.send("workspace:open", { path, issue, note });
    if (target.isLoadingMainFrame()) target.once("did-finish-load", send);
    else send();
  }
});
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
    viewer.start();
    onUpdateEvent((payload) => {
      for (const target of BrowserWindow.getAllWindows()) {
        if (!target.isDestroyed() && !target.webContents.isDestroyed()) {
          target.webContents.send(UPDATE_EVENT_CHANNEL, payload);
        }
      }
    });
  });

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
