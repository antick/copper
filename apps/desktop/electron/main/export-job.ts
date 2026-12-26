/** Runs one export for the terminal in a window that nobody sees. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { app, BrowserWindow, ipcMain } from "electron";
import { type ExportJob, exportArgument } from "../../shared/export-job";
import type { AppCommand } from "../native/command-line/app-commands";
import { indexPathFor } from "../native/index/db";
import { indexVault } from "../native/index/indexer";
import { handleCommand } from "./handlers";
import { type NoteExportFormat, renderPdf, writeSite } from "./note-export";
import { resolvePreloadScript } from "./preload-path";
import { assertTrustedSender, secureWindow } from "./security";
import { rendererLocation } from "./security-policy";
import { appState } from "./state";

const LONGEST_MS = 5 * 60_000;
/** What the hidden page needs to read notes. It can change nothing. */
const READING = new Set([
  "read_file",
  "read_binary_file",
  "binary_file_metadata",
  "vault_tree",
  "list_notes",
  "search_vault",
  "note_path_by_title",
  "list_note_records",
  "list_note_todos",
  "load_settings",
]);

/** Its own place for the browser, so that an open Copper is not disturbed. */
export function prepareExport(): void {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "copper-export-"));
  app.setPath("sessionData", folder);
  app.on("quit", () => fs.rmSync(folder, { recursive: true, force: true }));
  if (
    process.platform === "linux" &&
    !process.env.DISPLAY &&
    !process.env.WAYLAND_DISPLAY
  )
    app.commandLine.appendSwitch("ozone-platform", "headless");
}

async function save(
  job: ExportJob,
  output: string,
  command: string,
  args: Record<string, unknown>,
): Promise<string> {
  if (command === "export_site") {
    await writeSite(
      path.dirname(output),
      path.basename(output),
      args.pages as { path: string; html: string }[],
    );
    return output;
  }
  const data =
    command === "export_file"
      ? Buffer.from(String(args.data), "base64")
      : (args.format as NoteExportFormat) === "pdf"
        ? await renderPdf(String(args.html))
        : Buffer.from(String(args.html), "utf8");
  if (job.format !== args.format) throw new Error("Unexpected format");
  fs.writeFileSync(output, data);
  return "saved";
}

export function runExport({
  vault,
  job,
  output,
}: Extract<AppCommand, { kind: "export" }>): Promise<void> {
  appState.vaults?.openVault(vault.path);
  indexVault(indexPathFor(appState.dataDir, vault.id), vault.path);
  const location = rendererLocation(import.meta.dirname);
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      additionalArguments: [exportArgument(job)],
      preload: resolvePreloadScript(import.meta.dirname),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  secureWindow(window, location);
  return new Promise((resolve, reject) => {
    const late = setTimeout(
      () => reject(new Error("The export took too long")),
      LONGEST_MS,
    );
    const end = (error?: Error) => {
      clearTimeout(late);
      if (error) reject(error);
      else resolve();
    };
    window.webContents.on("render-process-gone", () =>
      end(new Error("The export stopped")),
    );
    ipcMain.removeHandler("copper:invoke");
    ipcMain.handle(
      "copper:invoke",
      async (event, command: string, args: Record<string, unknown> = {}) => {
        try {
          assertTrustedSender(event);
          if (command === "finish_export") {
            end(args.error ? new Error(String(args.error)) : undefined);
            return null;
          }
          if (["export_note", "export_file", "export_site"].includes(command))
            return await save(job, output, command, args);
          if (!READING.has(command))
            throw new Error(`An export can’t use ${command}`);
          return await handleCommand(command, args);
        } catch (error) {
          return {
            __copperError: {
              code: (error as { code?: string }).code ?? "error",
              message: (error as Error).message,
            },
          };
        }
      },
    );
    void window.loadURL(location);
  });
}
