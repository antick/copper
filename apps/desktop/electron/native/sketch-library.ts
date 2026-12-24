import fs from "node:fs";
import path from "node:path";
import { atomicWrite } from "./atomic-write";
import { CopperError } from "./errors";

const libraryPath = (dir: string) => path.join(dir, "sketch-library.json");

/** Shapes kept for reuse in any sketch, stored outside every Vault. */
export function loadSketchLibrary(dir: string): unknown[] {
  let raw: string;
  try {
    raw = fs.readFileSync(libraryPath(dir), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw CopperError.io(String(error));
  }
  try {
    const items: unknown = JSON.parse(raw).libraryItems;
    if (Array.isArray(items)) return items;
  } catch {
    // Reported below, so nothing replaces a file that could be repaired.
  }
  throw CopperError.invalid("The saved shapes could not be read.");
}

/** Writes Excalidraw's own library format, which its apps can open. */
export function saveSketchLibrary(dir: string, libraryItems: unknown[]): void {
  atomicWrite(
    libraryPath(dir),
    `${JSON.stringify({ type: "excalidrawlib", version: 2, source: "copper", libraryItems })}\n`,
  );
}
