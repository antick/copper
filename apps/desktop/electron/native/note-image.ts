import fs from "node:fs";
import path from "node:path";
import { fenceTracker } from "../../shared/markdown-code";
import {
  bareDestination,
  LINK_DESTINATION,
  resolveVaultPath,
  unarchivedPath,
} from "../../shared/vault-links";
import { resolveInVault } from "./path";

const IMAGE = new RegExp(
  String.raw`!\[[^\]\n]*\]\((${LINK_DESTINATION})|!\[\[([^\]|\n]+)`,
  "g",
);
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif)$/i;

/** Vault path of the first image of a note that is in the Vault, or null. */
export function firstImage(
  root: string,
  notePath: string,
  body: string,
): string | null {
  if (!body.includes("![")) return null;
  const folder = path.posix.dirname(unarchivedPath(notePath));
  const inFence = fenceTracker();
  for (const line of body.split("\n")) {
    if (inFence(line) || !line.includes("![")) continue;
    for (const match of line.matchAll(IMAGE)) {
      let target = bareDestination(match[1] ?? match[2] ?? "").trim();
      if (/^[a-z][a-z\d+.-]*:/i.test(target)) continue;
      if (match[1])
        try {
          target = decodeURIComponent(target);
        } catch {
          // A stray percent sign is part of the name.
        }
      if (!IMAGE_FILE.test(target)) continue;
      // Images can also be written as a path from the Vault root.
      for (const from of folder === "." ? [""] : [folder, ""]) {
        const file = resolveVaultPath(from, target);
        try {
          if (file && fs.statSync(resolveInVault(root, file)).isFile())
            return file;
        } catch {
          // Try the next place.
        }
      }
    }
  }
  return null;
}
