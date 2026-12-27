import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const electron = vi.hoisted(() => {
  const exportSession = {
    setPermissionRequestHandler: vi.fn(),
    webRequest: { onBeforeRequest: vi.fn() },
    clearStorageData: vi.fn(async () => undefined),
  };
  const windows: { loaded?: string; destroyed: boolean }[] = [];
  class FakeWindow {
    static fromWebContents = vi.fn();
    state: { loaded?: string; destroyed: boolean } = { destroyed: false };
    webContents = {
      setWindowOpenHandler: vi.fn(),
      on: vi.fn(),
      printToPDF: vi.fn(async () => Buffer.from("%PDF")),
    };
    constructor() {
      windows.push(this.state);
    }
    async loadURL(url: string) {
      this.state.loaded = url;
    }
    destroy() {
      this.state.destroyed = true;
    }
  }
  return {
    showSaveDialog: vi.fn(),
    fromWebContents: FakeWindow.fromWebContents,
    FakeWindow,
    windows,
    exportSession,
    fromPartition: vi.fn(() => exportSession),
  };
});
vi.mock("electron", () => ({
  BrowserWindow: electron.FakeWindow,
  dialog: { showSaveDialog: electron.showSaveDialog },
  session: { fromPartition: electron.fromPartition },
}));

import { validateInvocation } from "../../src/lib/copper/command-contract";
import { setLock } from "../native/locks";
import {
  allowedExportRequest,
  EXPORT_WINDOW_OPTIONS,
  exportFileName,
  exportNote,
  withExportExtension,
} from "./note-export";

let folder: string;
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "copper-export-test-"));
  electron.fromWebContents.mockReturnValue({});
});
afterEach(() => {
  vi.clearAllMocks();
  fs.rmSync(folder, { recursive: true, force: true });
});

it("suggests a safe file name with the export extension", () => {
  expect(exportFileName("Trip plan", "pdf")).toBe("Trip plan.pdf");
  expect(exportFileName("../a/b:c*?", "html")).toBe("a b c.html");
  expect(exportFileName("   ", "pdf")).toBe("Note.pdf");
  expect(withExportExtension("/tmp/out", "pdf")).toBe("/tmp/out.pdf");
  expect(withExportExtension("/tmp/out.HTML", "html")).toBe("/tmp/out.HTML");
});

it("renders PDFs without scripts and loads only the export document and images", () => {
  expect(EXPORT_WINDOW_OPTIONS.show).toBe(false);
  expect(EXPORT_WINDOW_OPTIONS.webPreferences).toMatchObject({
    javascript: false,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
  });
  const documentUrl = "file:///tmp/copper-export-1/note.html";
  const documents = new Set([documentUrl]);
  expect(allowedExportRequest(documentUrl, documents)).toBe(true);
  expect(allowedExportRequest("data:image/png;base64,AA", documents)).toBe(
    true,
  );
  expect(allowedExportRequest("https://example.com/a.png", documents)).toBe(
    true,
  );
  for (const url of [
    "file:///etc/passwd",
    "http://example.com/a.png",
    "copper://vault/a.md",
  ])
    expect(allowedExportRequest(url, documents)).toBe(false);
});

it("writes HTML exports with the forced extension", async () => {
  const target = path.join(folder, "Exported");
  electron.showSaveDialog.mockResolvedValue({
    canceled: false,
    filePath: target,
  });
  await expect(
    exportNote({} as never, {
      format: "html",
      name: "My note",
      html: "<p>Hi</p>",
    }),
  ).resolves.toBe("saved");
  expect(electron.showSaveDialog.mock.calls[0][1]).toMatchObject({
    defaultPath: "My note.html",
  });
  expect(fs.readFileSync(`${target}.html`, "utf8")).toBe("<p>Hi</p>");
});

it("writes nothing when the save dialog is canceled", async () => {
  electron.showSaveDialog.mockResolvedValue({ canceled: true });
  await expect(
    exportNote({} as never, { format: "pdf", name: "n", html: "x" }),
  ).resolves.toBe("canceled");
  expect(fs.readdirSync(folder)).toEqual([]);
});

it("accepts only valid export commands", () => {
  expect(
    validateInvocation("export_note", {
      format: "pdf",
      name: "n",
      html: "<p></p>",
    }),
  ).toEqual({ format: "pdf", name: "n", html: "<p></p>" });
  for (const args of [
    { format: "docx", name: "n", html: "" },
    { format: "pdf", name: "n" },
    { format: "pdf", name: "n", html: "", path: "/etc/passwd" },
  ])
    expect(() => validateInvocation("export_note", args)).toThrow();
});

it("renders every PDF export in one shared session and clears it afterwards", async () => {
  const targets = ["one.pdf", "two.pdf"].map((name) => path.join(folder, name));
  for (const filePath of targets) {
    electron.showSaveDialog.mockResolvedValueOnce({
      canceled: false,
      filePath,
    });
    await expect(
      exportNote({} as never, {
        format: "pdf",
        name: "Note",
        html: "<p>x</p>",
      }),
    ).resolves.toBe("saved");
    expect(fs.readFileSync(filePath, "utf8")).toBe("%PDF");
  }
  expect(electron.fromPartition).toHaveBeenCalledTimes(1);
  expect(
    electron.exportSession.webRequest.onBeforeRequest,
  ).toHaveBeenCalledTimes(1);
  expect(electron.exportSession.clearStorageData).toHaveBeenCalledTimes(2);
  expect(electron.windows.slice(-2).every((window) => window.destroyed)).toBe(
    true,
  );

  // A finished export's document is no longer allowed to load.
  const filter = electron.exportSession.webRequest.onBeforeRequest.mock
    .calls[0][0] as (
    details: { url: string },
    callback: (response: { cancel: boolean }) => void,
  ) => void;
  const loaded = electron.windows.at(-1)?.loaded ?? "";
  expect(loaded).toMatch(/^file:/);
  const callback = vi.fn();
  filter({ url: loaded }, callback);
  expect(callback).toHaveBeenCalledWith({ cancel: true });
});

it("does not write an export over a locked file", async () => {
  fs.writeFileSync(path.join(folder, "kept.html"), "mine");
  setLock(folder, "kept.html", true);
  electron.showSaveDialog.mockResolvedValue({
    canceled: false,
    filePath: path.join(folder, "kept.html"),
  });
  await expect(
    exportNote({} as never, { format: "html", name: "n", html: "x" }),
  ).rejects.toThrow(/“kept.html” is locked/);
  expect(fs.readFileSync(path.join(folder, "kept.html"), "utf8")).toBe("mine");
});
