/**
 * Reads the text of PDFs in a worker thread, one file at a time. The parent
 * gets the pages in small groups, so it can keep what is there when it ends a
 * file that takes too long.
 */
import fs from "node:fs";
import { parentPort } from "node:worker_threads";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
// Without this pdf.js looks for the file of its own worker beside this one.
// @ts-expect-error The package has no types for this file.
import * as pdfjsWorker from "pdfjs-dist/legacy/build/pdf.worker.mjs";
import type { PdfPageText, PdfTextAsk, PdfTextReply } from "./pdf-text";

(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = pdfjsWorker;

const GROUP = 20;
const say = (reply: PdfTextReply) => parentPort?.postMessage(reply);

/**
 * Letters and signs of languages that write without spaces, also beside words
 * and numbers in Latin letters.
 */
const NO_SPACES = String.raw`[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\u3000-\u303f\u30fc\uff01-\uff65]`;
const LINE_IN_WORD = new RegExp(
  `(?<=${NO_SPACES}) ?\\n\\s*| ?\\n\\s*(?=${NO_SPACES})`,
  "gu",
);

/**
 * The text of a page with one sentence on each line, because the lines of a
 * PDF end in the middle of a sentence.
 */
function sentences(items: readonly object[]): string {
  let text = "";
  for (const item of items as { str?: string; hasEOL?: boolean }[]) {
    if (item.str === undefined) continue;
    text += item.str;
    if (item.hasEOL) text += "\n";
  }
  return text
    .replace(/(\p{Ll})[-\u00ad\u2010]\n(?=\p{Ll})/gu, "$1")
    .replace(/[^\S\n]+/g, " ")
    .replace(LINE_IN_WORD, "")
    .replace(/\s+/g, " ")
    .replace(/([.!?…]["”’)\]]?) (?=[^\p{Ll}])|([。！？])/gu, "$1$2\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

async function read({ file, maxPages, maxLetters }: PdfTextAsk) {
  const task = pdfjs.getDocument({
    data: new Uint8Array(fs.readFileSync(file)),
    useWasm: false,
    useWorkerFetch: false,
    useSystemFonts: true,
    enableXfa: false,
    disableFontFace: true,
    verbosity: 0,
  });
  try {
    const pdf = await task.promise;
    say({ kind: "opened", count: pdf.numPages });
    let pages: PdfPageText[] = [];
    let letters = 0;
    const last = Math.min(pdf.numPages, maxPages);
    for (let number = 1; number <= last && letters < maxLetters; number++) {
      try {
        const page = await pdf.getPage(number);
        const { items } = await page.getTextContent();
        const text = sentences(items);
        letters += text.length;
        if (text) pages.push({ page: number, text });
        page.cleanup();
      } catch {
        // One damaged page does not hide the others.
      }
      if (pages.length === GROUP) {
        say({ kind: "pages", pages });
        pages = [];
      }
    }
    if (pages.length) say({ kind: "pages", pages });
  } finally {
    await task.destroy();
  }
}

parentPort?.on("message", (ask: PdfTextAsk) => {
  read(ask).then(
    () => say({ kind: "done", readable: true }),
    // Damaged, protected or gone.
    () => say({ kind: "done", readable: false }),
  );
});
