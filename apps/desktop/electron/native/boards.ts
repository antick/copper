import fs from "node:fs";
import path from "node:path";
import {
  parseCanvas,
  renameInCanvas,
  serializeCanvas,
} from "../../src/features/boards/json-canvas";
import { atomicWrite } from "./atomic-write";
import { MAX_SUPPORTED_FILE_SIZE, SKIP_DIR_NAMES } from "./constants";
import { readFile } from "./files/service";
import type { LinkEdit } from "./note-links";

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
  preview?: LinkEdit[],
): string[] {
  if (from === to) return [];
  const changed: string[] = [];
  for (const absolute of boardFiles(root)) {
    try {
      if (fs.statSync(absolute).size > MAX_SUPPORTED_FILE_SIZE) continue;
      const source = path.relative(root, absolute).split(path.sep).join("/");
      const [contents, revision] = readFile(root, source);
      const updated = renameInCanvas(parseCanvas(contents), from, to);
      if (!updated) continue;
      const next = serializeCanvas(updated);
      if (preview) {
        const place =
          source === from || source.startsWith(`${from}/`)
            ? to + source.slice(from.length)
            : source;
        preview.push({ source, place, contents, next, hash: revision.hash });
      } else atomicWrite(absolute, next);
      changed.push(source);
    } catch {
      // A broken board must not block the rename.
    }
  }
  return changed;
}
