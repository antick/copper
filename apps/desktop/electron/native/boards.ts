import fs from "node:fs";
import path from "node:path";
import {
  parseCanvas,
  renameInCanvas,
  serializeCanvas,
} from "../../src/features/boards/json-canvas";
import { atomicWrite } from "./atomic-write";
import { MAX_SUPPORTED_FILE_SIZE, SKIP_DIR_NAMES } from "./constants";

function boardFiles(directory: string, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || SKIP_DIR_NAMES.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) boardFiles(absolute, found);
    else if (entry.isFile() && /\.canvas$/i.test(entry.name))
      found.push(absolute);
  }
  return found;
}

/**
 * Points file cards on every board in the Vault at a file or folder renamed
 * through Copper. Boards that cannot be read or parsed are left alone.
 * Returns the Vault-relative paths of the boards that changed.
 */
export function followBoardRename(
  root: string,
  from: string,
  to: string,
): string[] {
  if (from === to) return [];
  const changed: string[] = [];
  for (const absolute of boardFiles(root)) {
    try {
      if (fs.statSync(absolute).size > MAX_SUPPORTED_FILE_SIZE) continue;
      const updated = renameInCanvas(
        parseCanvas(fs.readFileSync(absolute, "utf8")),
        from,
        to,
      );
      if (!updated) continue;
      atomicWrite(absolute, serializeCanvas(updated));
      changed.push(path.relative(root, absolute).split(path.sep).join("/"));
    } catch {
      // A broken board must not block the rename.
    }
  }
  return changed;
}
