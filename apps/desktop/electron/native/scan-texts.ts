import { Worker } from "node:worker_threads";
import type { FoundLines } from "../../shared/find-lines";
import { CopperError } from "./errors";

const TIME_LIMIT_MS = 2_000;

interface ScanInput {
  source: string;
  flags: string;
  texts: string[];
  limit: number;
}

/**
 * Runs as text in a worker, so it can't use anything from outside. A worker
 * can be stopped when an expression never ends.
 */
function scan({ source, flags, texts, limit }: ScanInput): FoundLines[] {
  const expression = new RegExp(source, flags);
  return texts.map((text) => {
    const found: FoundLines = { matches: [], total: 0 };
    text.split("\n").forEach((line, index) => {
      expression.lastIndex = 0;
      let match = expression.exec(line);
      // `x*` also finds nothing at all, which is no match.
      while (match && !match[0]) {
        expression.lastIndex++;
        match =
          expression.lastIndex > line.length ? null : expression.exec(line);
      }
      if (!match) return;
      found.total++;
      if (found.matches.length < limit)
        found.matches.push({
          line: index,
          from: match.index,
          to: match.index + match[0].length,
        });
    });
    return found;
  });
}

/** Finds the lines of each text that an expression matches. */
export function scanTexts(
  expression: RegExp,
  texts: string[],
  limit: number,
  time = TIME_LIMIT_MS,
): Promise<FoundLines[]> {
  const worker = new Worker(
    `const { parentPort, workerData } = require("node:worker_threads");
     parentPort.postMessage((${scan.toString()})(workerData));`,
    {
      eval: true,
      workerData: {
        source: expression.source,
        flags: expression.flags,
        texts,
        limit,
      } satisfies ScanInput,
    },
  );
  return new Promise<FoundLines[]>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          CopperError.invalid(
            "This search takes too long. Try a simpler expression.",
          ),
        ),
      time,
    );
    worker.once("message", (found: FoundLines[]) => {
      clearTimeout(timer);
      resolve(found);
    });
    worker.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  }).finally(() => void worker.terminate());
}
