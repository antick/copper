import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseFocus } from "../../shared/focus";
import { atomicWrite } from "./atomic-write";
import { CopperError } from "./errors";
import { resolveInVault } from "./path";

function file(root: string) {
  const target = resolveInVault(root, ".copper/focus.json");
  if (target !== path.join(fs.realpathSync(root), ".copper", "focus.json"))
    throw Error("Unsafe Focus path");
  return target;
}
const revision = (raw: string) =>
  createHash("sha256").update(raw).digest("hex");
export function readFocus(root: string) {
  const target = file(root);
  const raw = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : null;
  return {
    data: raw === null ? null : parseFocus(raw),
    revision: revision(raw ?? ""),
  };
}
export function writeFocus(root: string, raw: string, expected: string) {
  parseFocus(raw);
  atomicWrite(file(root), raw, () => {
    if (readFocus(root).revision !== expected)
      throw new CopperError(
        "focus_conflict",
        "Focus changed on disk. Reopen the Vault before saving.",
      );
  });
  return revision(raw);
}
