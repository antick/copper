import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const electron = vi.hoisted(() => ({
  showSaveDialog: vi.fn(),
  fromWebContents: vi.fn(),
}));
vi.mock("electron", () => ({
  BrowserWindow: { fromWebContents: electron.fromWebContents },
  dialog: { showSaveDialog: electron.showSaveDialog },
  session: {},
}));

import { validateInvocation } from "../../src/lib/copper/command-contract";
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
  expect(allowedExportRequest(documentUrl, documentUrl)).toBe(true);
  expect(allowedExportRequest("data:image/png;base64,AA", documentUrl)).toBe(
    true,
  );
  expect(allowedExportRequest("https://example.com/a.png", documentUrl)).toBe(
    true,
  );
  for (const url of [
    "file:///etc/passwd",
    "http://example.com/a.png",
    "copper://vault/a.md",
  ])
    expect(allowedExportRequest(url, documentUrl)).toBe(false);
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
