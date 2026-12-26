import fs from "node:fs";
import tty from "node:tty";
import { app } from "electron";
import { isCommand, runCommand } from "../native/command-line/run";

/** Writes all of it, also to a pipe that is full for a moment. */
function write(descriptor: number, text: string): void {
  let rest = Buffer.from(text);
  while (rest.length)
    try {
      rest = rest.subarray(fs.writeSync(descriptor, rest));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EAGAIN") {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
        continue;
      }
      // The reader has seen enough, as in `copper search a | head -1`.
      return;
    }
}

/**
 * Answers a command in the terminal, before Copper opens windows or looks for
 * a running copy. Returns the exit code, or null when Copper should open.
 */
export function answerCommand(dataDir: string): number | null {
  const args = process.argv.slice(process.defaultApp ? 2 : 1);
  if (process.platform === "win32" || !isCommand(args)) return null;
  return runCommand(args, {
    dataDir,
    version: app.getVersion(),
    input: () => (tty.isatty(0) ? null : fs.readFileSync(0, "utf8")),
    print: (text) => write(1, text),
    printError: (text) => write(2, text),
  });
}
