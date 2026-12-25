import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { copper } from "@/lib/copper";
import type { AssistantSource } from "../../../shared/assistant";

/** Text of each page of a Vault PDF, so an answer can cite pages. */
export async function pdfSources(
  vaultId: string,
  path: string,
): Promise<AssistantSource[]> {
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({
    data: await copper.files.readBinary(vaultId, path),
    useWasm: false,
    useWorkerFetch: false,
    useSystemFonts: true,
    enableXfa: false,
  });
  try {
    const pdf = await task.promise;
    const sources: AssistantSource[] = [];
    for (let page = 1; page <= pdf.numPages; page += 1) {
      const content = await (await pdf.getPage(page)).getTextContent();
      const text = content.items
        .map((item) =>
          "str" in item ? `${item.str}${item.hasEOL ? "\n" : ""}` : "",
        )
        .join("")
        .trim();
      if (text) sources.push({ title: `Page ${page}`, path, page, text });
    }
    if (!sources.length)
      throw new Error(
        "This PDF has no text to read. It may be a scan of images.",
      );
    return sources;
  } finally {
    await task.destroy();
  }
}
