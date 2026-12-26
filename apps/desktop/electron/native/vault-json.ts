import fs from "node:fs";
import path from "node:path";
import { COPPER_DIR } from "../../shared/task-paths";
import { atomicWrite } from "./atomic-write";
import { CopperError } from "./errors";
import { resolveInVault } from "./path";

/** Reads one of Copper's own files in a Vault. Undefined when there is none. */
export function readVaultJson(root: string, name: string): unknown {
  try {
    return JSON.parse(
      fs.readFileSync(resolveInVault(root, `${COPPER_DIR}/${name}`), "utf8"),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw CopperError.invalid(
      `${path.posix.basename(name)} in ${COPPER_DIR} is damaged. Fix or remove it first.`,
    );
  }
}

export function writeVaultJson(root: string, name: string, value: unknown) {
  const file = resolveInVault(root, `${COPPER_DIR}/${name}`);
  if (value === undefined) {
    fs.rmSync(file, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  atomicWrite(file, `${JSON.stringify(value, null, 2)}\n`);
}
