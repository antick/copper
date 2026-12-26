import fs from "node:fs";
import { fileExtension } from "../../../shared/file-kinds";
import { resolveInVault } from "../path";

/** Files that a system runs instead of showing. */
const PROGRAMS = new Set(
  "app appimage bat cmd com command cpl desktop exe hta jar jnlp js jse lnk msc msi msp pif ps1 psm1 reg scr sh url vb vbe vbs webloc wsf wsh".split(
    " ",
  ),
);

/** Whether opening the file with the system could run it as a program. */
export function runsAsProgram(
  absolute: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const target = fs.realpathSync(absolute);
  const metadata = fs.statSync(target);
  return (
    !metadata.isFile() ||
    PROGRAMS.has(fileExtension(target)) ||
    (platform !== "win32" &&
      (metadata.mode & 0o111) !== 0 &&
      /^#!|^\x7fELF|^[\xce\xcf\xfe]/.test(firstBytes(target)))
  );
}

function firstBytes(file: string): string {
  const handle = fs.openSync(file, "r");
  try {
    const bytes = Buffer.alloc(4);
    fs.readSync(handle, bytes, 0, 4, 0);
    return bytes.toString("latin1");
  } finally {
    fs.closeSync(handle);
  }
}

export interface FileFacts {
  size: number;
  mtimeMs: number;
  /** Where the file is on this computer. */
  absolute: string;
}

export function fileFacts(root: string, relative: string): FileFacts {
  const absolute = resolveInVault(root, relative);
  const { size, mtimeMs } = fs.statSync(absolute);
  return { size, mtimeMs, absolute };
}
