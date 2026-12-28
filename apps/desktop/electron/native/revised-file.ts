import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { COPPER_DIR } from "../../shared/task-paths";
import { atomicWrite } from "./atomic-write";
import { CopperError } from "./errors";
import { resolveInVault } from "./path";

const revisionOf = (raw: string) =>
  createHash("sha256").update(raw).digest("hex");

/**
 * One of Copper's own files in a Vault that other computers change too. A save
 * names the revision that it is based on, so that a newer file is never lost.
 */
export function revisedFile<Data>(
  name: string,
  parse: (raw: string) => Data,
  conflict: { code: string; message: string },
) {
  function place(root: string) {
    const target = resolveInVault(root, `${COPPER_DIR}/${name}`);
    if (target !== path.join(fs.realpathSync(root), COPPER_DIR, name))
      throw CopperError.invalid(`${COPPER_DIR}/${name} must not be a link`);
    return target;
  }
  function read(root: string): { data: Data | null; revision: string } {
    const target = place(root);
    const raw = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : null;
    try {
      return {
        data: raw === null ? null : parse(raw),
        revision: revisionOf(raw ?? ""),
      };
    } catch {
      throw CopperError.invalid(
        `${name} in ${COPPER_DIR} is damaged, or a newer Copper wrote it. Fix or remove it first.`,
      );
    }
  }
  function write(root: string, raw: string, expected: string): string {
    parse(raw);
    atomicWrite(place(root), raw, () => {
      if (read(root).revision !== expected)
        throw new CopperError(conflict.code, conflict.message);
    });
    return revisionOf(raw);
  }
  return { read, write };
}
