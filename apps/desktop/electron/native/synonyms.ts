import fs from "node:fs";
import path from "node:path";
import { COPPER_DIR } from "../../shared/task-paths";
import { atomicWrite } from "./atomic-write";
import { CopperError } from "./errors";
import { resolveInVault } from "./path";

const FILE = `${COPPER_DIR}/search.json`;
const MAX_GROUPS = 500;

/** Groups of words that search treats as the same. They travel with the Vault. */
export function readSynonyms(root: string): string[][] {
  let stored: unknown;
  try {
    stored = JSON.parse(fs.readFileSync(resolveInVault(root, FILE), "utf8"));
  } catch {
    return [];
  }
  const groups = (stored as { synonyms?: unknown } | null)?.synonyms;
  return cleanSynonyms(groups);
}

export function cleanSynonyms(groups: unknown): string[][] {
  if (!Array.isArray(groups)) return [];
  return groups
    .filter(Array.isArray)
    .map((group) => [
      ...new Set(
        (group as unknown[])
          .filter((word): word is string => typeof word === "string")
          .map((word) => word.trim().slice(0, 100))
          .filter(Boolean),
      ),
    ])
    .filter((group) => group.length > 1)
    .slice(0, MAX_GROUPS);
}

export function writeSynonyms(root: string, groups: unknown): string[][] {
  const synonyms = cleanSynonyms(groups);
  const file = resolveInVault(root, FILE);
  let other: Record<string, unknown> = {};
  if (fs.existsSync(file))
    try {
      other = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      throw CopperError.invalid(
        `${path.basename(FILE)} in ${COPPER_DIR} is damaged. Fix or remove it first.`,
      );
    }
  atomicWrite(file, `${JSON.stringify({ ...other, synonyms }, null, 2)}\n`);
  return synonyms;
}
