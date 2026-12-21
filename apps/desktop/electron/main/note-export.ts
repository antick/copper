import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  BrowserWindow,
  type BrowserWindowConstructorOptions,
  dialog,
  session,
  type WebContents,
} from "electron";

export type NoteExportFormat = "pdf" | "html";

const FORMATS = {
  pdf: { name: "PDF document", extension: "pdf" },
  html: { name: "HTML document", extension: "html" },
} as const;

/** A safe default file name: no folders, reserved or control characters. */
export function exportFileName(name: string, format: NoteExportFormat) {
  const base =
    name
      // biome-ignore lint/suspicious/noControlCharactersInRegex: strip control characters from file names
      .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\.+/, "")
      .slice(0, 120)
      .trim() || "Note";
  return `${base}.${FORMATS[format].extension}`;
}

/** Keep the chosen location and force the export format's extension. */
export function withExportExtension(file: string, format: NoteExportFormat) {
  const extension = `.${FORMATS[format].extension}`;
  return file.toLowerCase().endsWith(extension) ? file : `${file}${extension}`;
}

/** The PDF renderer may load only its own document, embedded data and https images. */
export function allowedExportRequest(url: string, documentUrl: string) {
  if (url === documentUrl) return true;
  return url.startsWith("data:") || url.startsWith("https://");
}

export const EXPORT_WINDOW_OPTIONS: BrowserWindowConstructorOptions = {
  show: false,
  width: 900,
  height: 1200,
  webPreferences: {
    javascript: false,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    webSecurity: true,
    devTools: false,
    spellcheck: false,
  },
};

async function renderPdf(html: string): Promise<Buffer> {
  const folder = await mkdtemp(path.join(os.tmpdir(), "copper-export-"));
  const file = path.join(folder, "note.html");
  const documentUrl = pathToFileURL(file).toString();
  const partition = session.fromPartition(`copper-export-${randomUUID()}`, {
    cache: false,
  });
  partition.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );
  partition.webRequest.onBeforeRequest((details, callback) =>
    callback({ cancel: !allowedExportRequest(details.url, documentUrl) }),
  );
  const window = new BrowserWindow({
    ...EXPORT_WINDOW_OPTIONS,
    webPreferences: {
      ...EXPORT_WINDOW_OPTIONS.webPreferences,
      session: partition,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  try {
    await writeFile(file, html, "utf8");
    await window.loadURL(documentUrl);
    return await window.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
    });
  } finally {
    window.destroy();
    await rm(folder, { recursive: true, force: true });
  }
}

export async function exportNote(
  sender: WebContents,
  payload: { format: NoteExportFormat; name: string; html: string },
): Promise<"saved" | "canceled"> {
  const owner = BrowserWindow.fromWebContents(sender);
  if (!owner) throw new Error("The note window is closed.");
  const format = FORMATS[payload.format];
  const result = await dialog.showSaveDialog(owner, {
    title: `Export as ${payload.format === "pdf" ? "PDF" : "HTML"}`,
    defaultPath: exportFileName(payload.name, payload.format),
    filters: [{ name: format.name, extensions: [format.extension] }],
  });
  if (result.canceled || !result.filePath) return "canceled";
  const target = withExportExtension(result.filePath, payload.format);
  const data =
    payload.format === "pdf"
      ? await renderPdf(payload.html)
      : Buffer.from(payload.html, "utf8");
  await writeFile(target, data);
  return "saved";
}
