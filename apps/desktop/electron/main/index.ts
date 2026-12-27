import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { LINK_SCHEME, readAppLink } from "../../shared/app-link";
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
  refreshTray,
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
import {
  answerCommand,
  complain,
  exportFolder,
  exportInCopy,
  readWindowCommand,
  say,
} from "./command-line";
import { runExport } from "./export-job";
import { focusDesktop, miniAction } from "./focus";
import { handleCommand, vaultRoot } from "./handlers";
import { APP_IDENTITY, userDataPath } from "./identity";
import { allowMedia, serveMedia } from "./media";
import { installApplicationMenu } from "./menu";
import {
  exportFile,
  exportNote,
  exportSite,
  type NoteExportFormat,
  type SitePage,
} from "./note-export";
import {
  floatingShortcutWorks,
  floatNote,
  installNoteWindows,
  isNoteWindow,
  noteWindowInvoke,
  noteWindowRoots,
  openNoteWindow,
  sendToNoteWindows,
  syncFloatingShortcut,
  type WorkspacePlace,
} from "./note-window";
import { passwordStore } from "./password-store";
import { installQuietWindows } from "./quiet-windows";
import { installRecentNotes } from "./recent-notes";
import { installReminders } from "./reminders";
import { isPackagedApp } from "./runtime";
import { assertTrustedSender, openExternalLink } from "./security";
import { handleSpeech, SPEECH_COMMANDS } from "./speech";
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
import { alsoWatchFor, setWatchWindow } from "./watch";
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
// Chromium asks the speech service of Linux for voices only with this.
if (process.platform === "linux")
  app.commandLine.appendSwitch("enable-speech-dispatcher");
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
      if (command === "export_file")
        return await exportFile(
          event.sender,
          payload as {
            format: "docx" | "epub";
            name: string;
            data: string;
          },
        );
      if (command === "export_site")
        return await exportSite(
          event.sender,
          payload as { name: string; pages: SitePage[] },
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
      if (SPEECH_COMMANDS.has(command))
        return await handleSpeech(command, payload);
      const result = await handleCommand(command, payload);
      if (command === "save_settings" || command === "import_settings") {
        syncCaptureShortcut();
        syncFloatingShortcut();
        syncBackground();
        sendToNoteWindows("settings:changed", null);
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
const asked =
  exitCode === null ? readWindowCommand(app.getPath("userData")) : null;
const job = asked && typeof asked === "object" ? asked : null;
const elsewhere = job?.kind === "export" ? exportInCopy() : null;
if (elsewhere !== null) process.exit(elsewhere);
if (typeof asked === "number") app.exit(asked);
// An open Copper is not disturbed by a browser with a place of its own.
const folder = job?.kind === "export" && exportFolder();
if (folder) app.setPath("sessionData", folder);
const wanted =
  job?.kind === "open"
    ? job.link
    : process.argv.find((arg) => readAppLink(arg));
const primary =
  exitCode === null &&
  typeof asked !== "number" &&
  job?.kind !== "export" &&
  app.requestSingleInstanceLock({ link: wanted });
if (!primary && exitCode === null && asked === null) app.quit();
else if (!primary && job?.kind === "open") app.quit();
if (job?.kind === "export")
  void app.whenReady().then(async () => {
    readyPaths();
    try {
      say(await runExport(job));
      app.exit(0);
    } catch (error) {
      complain((error as Error).message);
      app.exit(1);
    }
  });
function showMain(
  folder?: string,
  issue?: string,
  note?: string,
  today?: boolean,
  place?: WorkspacePlace,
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
      target.send("workspace:open", {
        path,
        issue,
        note,
        today,
        ...place,
      });
    if (target.isLoadingMainFrame()) target.once("did-finish-load", send);
    else send();
  }
}
/** Shows what a link from another app or from the terminal means. */
function followLink(text: string): void {
  const link = readAppLink(text);
  if (!link) return;
  const recent = appState.vaults?.listRecent() ?? [];
  const vault = link.vault
    ? recent.find(({ id, name }) => [id, name].includes(link.vault ?? ""))
    : recent[0];
  if (!vault) {
    showMain();
    dialog.showErrorBox(
      "Copper can’t open this link",
      link.vault
        ? `Open the Vault “${link.vault.slice(0, 100)}” in Copper once, and try again.`
        : "Open a Vault in Copper first.",
    );
    return;
  }
  if (link.kind === "open")
    showMain(vault.path, undefined, link.path, false, {
      heading: link.heading,
    });
  else if (link.kind === "search")
    showMain(vault.path, undefined, undefined, false, { search: link.query });
  else showMain(vault.path, undefined, undefined, true);
}
let ready = false;
const links = wanted ? [wanted] : [];
app.on("open-url", (event, url) => {
  event.preventDefault();
  if (ready) followLink(url);
  else links.push(url);
});
app.on("second-instance", (_event, _args, _cwd, data) => {
  const { link } = (data ?? {}) as { link?: string };
  if (link) followLink(link);
});
const viewer = installViewer(showMain, openCapture, () => links.length > 0);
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
    installQuietWindows();
    installCapture(() => showMain());
    installNoteWindows(showMain);
    alsoWatchFor({ send: sendToNoteWindows, roots: noteWindowRoots });
    installBackground();
    installReminders((root) => showMain(root, undefined, undefined, true));
    if (startsInBackground(process.argv)) showTray(() => showMain());
    installRecentNotes(followLink, refreshTray);
    viewer.start();
    ready = true;
    for (const link of links.splice(0)) followLink(link);
    if (isPackagedApp()) app.setAsDefaultProtocolClient(LINK_SCHEME);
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
