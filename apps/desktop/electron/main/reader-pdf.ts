import { writeFile } from "node:fs/promises";
import { BrowserWindow, dialog, type WebContents } from "electron";

export async function saveReaderPdf(sender: WebContents) {
  const owner = BrowserWindow.fromWebContents(sender);
  if (!owner) throw Error("Document closed");
  const result = await dialog.showSaveDialog(owner, {
    defaultPath: "Document.pdf",
    filters: [{ name: "PDF document", extensions: ["pdf"] }],
  });
  if (result.canceled || !result.filePath) return "Canceled";
  if (!/\.pdf$/i.test(result.filePath)) throw Error("Choose a PDF filename");
  const data = await sender.printToPDF({ printBackground: true });
  await writeFile(result.filePath, data);
  return "PDF saved";
}
