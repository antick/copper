import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

/** Switches for the browser on a computer without a display. */
const WITHOUT_DISPLAY = ["--ozone-platform=headless", "--disable-gpu"];
/** Where the copy that exports keeps the data of its browser. */
const EXPORT_FOLDER = "COPPER_EXPORT_FOLDER";
export const exportFolder = () => process.env[EXPORT_FOLDER];

/** What the user typed after the name of the app. */
const commandArguments = () =>
  process.argv.slice(
    (process.defaultApp ? 2 : 1) +
      (process.argv[1] === WITHOUT_DISPLAY[0] ? WITHOUT_DISPLAY.length : 0),
  );

/**
 * Runs an export in a copy of Copper and returns its exit code, or null in the
 * copy itself. The browser picks its display before this code can change it,
 * and it writes its data until its very end, so both need another process.
 */
export function exportInCopy(): number | null {
  if (exportFolder()) return null;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "copper-export-"));
  const shown =
    process.platform !== "linux" ||
    process.env.DISPLAY ||
    process.env.WAYLAND_DISPLAY;
  try {
    const { status } = spawnSync(
      process.execPath,
      [...(shown ? [] : WITHOUT_DISPLAY), ...process.argv.slice(1)],
      { stdio: "inherit", env: { ...process.env, [EXPORT_FOLDER]: folder } },
    );
    // Without a code the copy crashed, and it could not say so itself.
    if (status === null) complain("The export stopped before it was done");
    return status ?? 1;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** A command that needs windows, or its exit code when it is wrong. */
export function readWindowCommand(dataDir: string): AppCommand | number | null {
  const args = commandArguments();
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
  const args = commandArguments();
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
