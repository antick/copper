import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  BrowserWindow,
  type BrowserWindowConstructorOptions,
  dialog,
  type Session,
  session,
  type WebContents,
} from "electron";
import { assertUnlocked } from "../native/locks";

export type NoteExportFormat = "pdf" | "html";

const FORMATS = {
  docx: { name: "Word document", extension: "docx" },
  epub: { name: "ePub book", extension: "epub" },
  pdf: { name: "PDF document", extension: "pdf" },
  html: { name: "HTML document", extension: "html" },
} as const;

/** A safe default file name: no folders, reserved or control characters. */
export function exportFileName(name: string, format: keyof typeof FORMATS) {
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
export function withExportExtension(
  file: string,
  format: keyof typeof FORMATS,
) {
  const extension = `.${FORMATS[format].extension}`;
  return file.toLowerCase().endsWith(extension) ? file : `${file}${extension}`;
}

/** The PDF renderer may load only export documents, embedded data and https images. */
export function allowedExportRequest(
  url: string,
  documents: ReadonlySet<string>,
) {
  if (documents.has(url)) return true;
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

/** Documents of the PDF exports in progress, which the export session may load. */
const exportDocuments = new Set<string>();
let exportSession: Session | undefined;

/** One in-memory session for every PDF export, so exports do not leave sessions behind. */
function exportPartition() {
  if (exportSession) return exportSession;
  exportSession = session.fromPartition("copper-export", { cache: false });
  exportSession.setPermissionRequestHandler(
    (_contents, _permission, callback) => callback(false),
  );
  exportSession.webRequest.onBeforeRequest((details, callback) =>
    callback({ cancel: !allowedExportRequest(details.url, exportDocuments) }),
  );
  return exportSession;
}

export async function renderPdf(html: string): Promise<Buffer> {
  const folder = await mkdtemp(path.join(os.tmpdir(), "copper-export-"));
  const file = path.join(folder, "note.html");
  const documentUrl = pathToFileURL(file).toString();
  const partition = exportPartition();
  const window = new BrowserWindow({
    ...EXPORT_WINDOW_OPTIONS,
    webPreferences: {
      ...EXPORT_WINDOW_OPTIONS.webPreferences,
      session: partition,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  exportDocuments.add(documentUrl);
  try {
    await writeFile(file, html, "utf8");
    await window.loadURL(documentUrl);
    return await window.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
    });
  } finally {
    exportDocuments.delete(documentUrl);
    window.destroy();
    await rm(folder, { recursive: true, force: true });
    if (exportDocuments.size === 0)
      await partition.clearStorageData().catch(() => undefined);
  }
}

async function askForPlace(
  sender: WebContents,
  name: string,
  format: keyof typeof FORMATS,
): Promise<string | null> {
  const owner = BrowserWindow.fromWebContents(sender);
  if (!owner) throw new Error("The note window is closed.");
  const { name: kind, extension } = FORMATS[format];
  const result = await dialog.showSaveDialog(owner, {
    title: `Export as ${kind.replace(/ (document|book)$/, "")}`,
    defaultPath: exportFileName(name, format),
    filters: [{ name: kind, extensions: [extension] }],
  });
  return result.canceled || !result.filePath
    ? null
    : withExportExtension(result.filePath, format);
}

export async function exportNote(
  sender: WebContents,
  payload: { format: NoteExportFormat; name: string; html: string },
): Promise<"saved" | "canceled"> {
  const target = await askForPlace(sender, payload.name, payload.format);
  if (!target) return "canceled";
  assertUnlocked(target);
  await writeFile(
    target,
    payload.format === "pdf"
      ? await renderPdf(payload.html)
      : Buffer.from(payload.html, "utf8"),
  );
  return "saved";
}

export async function exportFile(
  sender: WebContents,
  payload: { format: "docx" | "epub"; name: string; data: string },
): Promise<"saved" | "canceled"> {
  const target = await askForPlace(sender, payload.name, payload.format);
  if (!target) return "canceled";
  assertUnlocked(target);
  await writeFile(target, Buffer.from(payload.data, "base64"));
  return "saved";
}

export interface SitePage {
  path: string;
  html: string;
}

/** Writes pages into a folder that is not there yet, and nowhere else. */
export async function writeSite(
  parent: string,
  name: string,
  pages: readonly SitePage[],
): Promise<string> {
  const base = exportFileName(name, "html").replace(/\.html$/, "");
  let folder = path.join(parent, base);
  for (let count = 2; existsSync(folder); count += 1)
    folder = path.join(parent, `${base} ${count}`);
  assertUnlocked(folder);
  for (const page of pages) {
    const file = path.resolve(folder, page.path);
    if (!file.startsWith(folder + path.sep) || !file.endsWith(".html"))
      throw new Error("Invalid page of the website");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, page.html, { flag: "wx" });
  }
  return folder;
}

export async function exportSite(
  sender: WebContents,
  payload: { name: string; pages: SitePage[] },
): Promise<string | null> {
  const owner = BrowserWindow.fromWebContents(sender);
  if (!owner) throw new Error("The note window is closed.");
  const result = await dialog.showOpenDialog(owner, {
    title: "Choose where the website goes",
    buttonLabel: "Export here",
    properties: ["openDirectory", "createDirectory"],
  });
  const parent = result.filePaths[0];
  return result.canceled || !parent
    ? null
    : writeSite(parent, payload.name, payload.pages);
}
