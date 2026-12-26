import fs from "node:fs";
import tty from "node:tty";
import { app } from "electron";
import {
  type AppCommand,
  readAppCommand,
} from "../native/command-line/app-commands";
import { createMcpServer } from "../native/command-line/mcp";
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
 * Talks to another AI app until it closes the line. It waits for each message
 * in place, so Copper needs no window system for it.
 */
function serveMcp(dataDir: string, args: string[]): number {
  const at = args.indexOf("--vault");
  const answer = createMcpServer({
    dataDir,
    version: app.getVersion(),
    vault: at < 0 ? undefined : args[at + 1],
  });
  const chunk = Buffer.alloc(64 * 1024);
  let rest = Buffer.alloc(0);
  for (;;) {
    let size: number;
    try {
      size = fs.readSync(0, chunk);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EAGAIN") {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
        continue;
      }
      return (error as NodeJS.ErrnoException).code === "EOF" ? 0 : 1;
    }
    if (!size) return 0;
    rest = Buffer.concat([rest, chunk.subarray(0, size)]);
    for (let end = rest.indexOf(10); end >= 0; end = rest.indexOf(10)) {
      const line = rest.subarray(0, end).toString("utf8").trim();
      rest = rest.subarray(end + 1);
      const reply = line && answer(line);
      if (reply) write(1, `${reply}\n`);
    }
  }
}

/** A command that needs windows, or its exit code when it is wrong. */
export function readWindowCommand(dataDir: string): AppCommand | number | null {
  const args = process.argv.slice(process.defaultApp ? 2 : 1);
  try {
    return readAppCommand(args, { dataDir }, process.cwd());
  } catch (error) {
    const wrong = (error as { code?: string }).code ?? "";
    write(
      2,
      `${(error as Error).message}\n${wrong === "usage" || wrong.startsWith("ERR_PARSE_ARGS") ? "Run `copper help` for the commands.\n" : ""}`,
    );
    return wrong === "usage" || wrong.startsWith("ERR_PARSE_ARGS") ? 2 : 1;
  }
}
export const say = (text: string) => write(1, `${text}\n`);
export const complain = (text: string) => write(2, `${text}\n`);

/**
 * Answers a command in the terminal, before Copper opens windows or looks for
 * a running copy. Returns the exit code, or null when Copper should open.
 */
export function answerCommand(dataDir: string): number | null {
  const args = process.argv.slice(process.defaultApp ? 2 : 1);
  if (args[0] === "mcp") return serveMcp(dataDir, args.slice(1));
  if (process.platform === "win32" || !isCommand(args)) return null;
  return runCommand(args, {
    dataDir,
    version: app.getVersion(),
    input: () => (tty.isatty(0) ? null : fs.readFileSync(0, "utf8")),
    print: (text) => write(1, text),
    printError: (text) => write(2, text),
  });
}
