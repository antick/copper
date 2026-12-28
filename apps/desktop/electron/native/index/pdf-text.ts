import fs from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";

export interface PdfPageText {
  page: number;
  /** One sentence on each line. */
  text: string;
}
export interface PdfTextLimits {
  maxPages: number;
  maxLetters: number;
  /** For one file. What was read until then is kept. */
  timeMs: number;
}
export type PdfTextAsk = { file: string } & Omit<PdfTextLimits, "timeMs">;
export type PdfTextReply =
  | { kind: "opened"; count: number }
  | { kind: "pages"; pages: PdfPageText[] }
  | { kind: "done"; readable: boolean };

const LIMITS: PdfTextLimits = {
  maxPages: 3_000,
  maxLetters: 20_000_000,
  timeMs: 90_000,
};
const MEMORY_MB = 768;

/** Beside this file: a script in the built app, and its source in tests. */
function workerFile(): string {
  const built = path.join(import.meta.dirname, "pdf-text-worker.js");
  return fs.existsSync(built)
    ? built
    : path.join(import.meta.dirname, "pdf-text-worker.ts");
}

/** Reads PDFs one after the other in a worker that starts when it is needed. */
export function pdfTextReader(limits: Partial<PdfTextLimits> = {}) {
  const { timeMs, ...sizes } = { ...LIMITS, ...limits };
  let worker: Worker | undefined;

  /** A file that is being read then counts as not readable. */
  function stop() {
    const old = worker;
    worker = undefined;
    void old?.terminate();
  }

  /**
   * Hands over the pages as they come. `onPages` returns whether to go on.
   * The result says whether the file could be read at all.
   */
  function read(
    file: string,
    onOpened: (count: number) => void,
    onPages: (pages: PdfPageText[]) => boolean,
  ): Promise<boolean> {
    // Both ends of the output are dropped. A PDF can cause many warnings.
    if (!worker) {
      const started = new Worker(workerFile(), {
        stdout: true,
        stderr: true,
        resourceLimits: { maxOldGenerationSizeMb: MEMORY_MB },
      });
      // An error between two files must not end Copper.
      started.on("error", () => undefined);
      // The next file then gets a new one.
      started.on("exit", () => {
        if (worker === started) worker = undefined;
      });
      worker = started;
    }
    const own = worker;
    // Reading never keeps Copper open.
    own.unref();
    return new Promise((resolve, reject) => {
      let opened = false;
      const end = (broken: boolean) => {
        clearTimeout(timer);
        own.off("message", hear).off("error", fail).off("exit", fail);
        if (broken) stop();
      };
      const finish = (readable: boolean, broken = false) => {
        end(broken);
        resolve(readable);
      };
      const timer = setTimeout(() => finish(opened, true), timeMs);
      timer.unref();
      // For example out of memory. Only the worker ends.
      const fail = () => finish(opened, true);
      const hear = (reply: PdfTextReply) => {
        try {
          if (reply.kind === "opened") {
            opened = true;
            onOpened(reply.count);
          } else if (reply.kind === "pages") {
            if (!onPages(reply.pages)) finish(true, true);
          } else finish(reply.readable);
        } catch (error) {
          // The PDF is fine. For example, the index can be busy.
          end(true);
          reject(error);
        }
      };
      own.on("message", hear).on("error", fail).on("exit", fail);
      own.postMessage({ file, ...sizes } satisfies PdfTextAsk);
    });
  }
  return { read, stop };
}
export type PdfTextReader = ReturnType<typeof pdfTextReader>;
