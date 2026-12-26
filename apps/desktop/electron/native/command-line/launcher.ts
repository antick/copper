import fs from "node:fs";
import path from "node:path";
import { atomicWrite } from "../atomic-write";
import { CopperError } from "../errors";

const MARK = "# Added by Copper from its settings.";
/** Makes a word that a shell reads as it is. */
const quoted = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`;

const contents = (program: readonly string[]) =>
  `#!/bin/sh\n${MARK}\nexec ${program.map(quoted).join(" ")} "$@"\n`;

function current(file: string): string | null {
  try {
    return fs.lstatSync(file).isFile() ? fs.readFileSync(file, "utf8") : "";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/** Whether the command is there and starts this copy of Copper. */
export const isLauncher = (file: string, program: readonly string[]) =>
  current(file) === contents(program);

function checkOwn(file: string) {
  const now = current(file);
  if (now !== null && !now.includes(MARK))
    throw CopperError.invalid(
      `${file} belongs to something else, so Copper left it alone`,
    );
}

export function addLauncher(file: string, program: readonly string[]): void {
  checkOwn(file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  atomicWrite(file, contents(program));
  fs.chmodSync(file, 0o755);
}

export function removeLauncher(file: string): void {
  checkOwn(file);
  fs.rmSync(file, { force: true });
}
