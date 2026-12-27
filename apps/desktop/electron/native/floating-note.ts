import fs from "node:fs";
import path from "node:path";
import { atomicWrite } from "./atomic-write";

/**
 * The note that floats over other apps. It has a file of its own, because the
 * window writes the settings as a whole and would put an older note back.
 */
export interface FloatingNote {
  /** Folder of the Vault. */
  vault: string;
  path: string;
}

const fileIn = (configDir: string) =>
  path.join(configDir, "floating-note.json");

export function readFloatingNote(configDir: string): FloatingNote | undefined {
  try {
    const value = JSON.parse(fs.readFileSync(fileIn(configDir), "utf8"));
    return typeof value?.vault === "string" && typeof value.path === "string"
      ? { vault: value.vault, path: value.path }
      : undefined;
  } catch {
    return undefined;
  }
}

export function saveFloatingNote(configDir: string, note: FloatingNote): void {
  atomicWrite(fileIn(configDir), `${JSON.stringify(note)}\n`);
}

/** Follows the note, or a folder around it, to a new place. */
export function moveFloatingNote(
  configDir: string,
  vault: string,
  from: string,
  to: string,
): void {
  const now = readFloatingNote(configDir);
  if (now?.vault !== vault) return;
  if (now.path === from) saveFloatingNote(configDir, { vault, path: to });
  else if (now.path.startsWith(`${from}/`))
    saveFloatingNote(configDir, {
      vault,
      path: to + now.path.slice(from.length),
    });
}
