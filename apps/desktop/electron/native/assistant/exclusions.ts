import fs from "node:fs";
import { propertyTags, tagCovers, tagPlaces } from "../../../shared/tags";
import {
  cleanVaultAssistant,
  type VaultAssistant,
} from "../../../shared/vault-assistant";
import { readFile } from "../files/service";
import { parseFrontmatter } from "../markdown/frontmatter";
import { normalizeRelative, resolveInVault, toPosix } from "../path";
import { readVaultJson, writeVaultJson } from "../vault-json";
import { assistantError } from "./providers";

const FILE = "assistant.json";
const STYLE_CHARACTERS = 6_000;

/** A damaged file stops AI instead of allowing everything. */
export const readVaultAssistant = (root: string): VaultAssistant =>
  cleanVaultAssistant(readVaultJson(root, FILE));

export function writeVaultAssistant(
  root: string,
  value: unknown,
): VaultAssistant {
  const next = cleanVaultAssistant(value);
  writeVaultJson(root, FILE, next);
  return next;
}

const inside = (path: string, folder: string) => {
  // Some systems treat "Private" and "private" as one folder.
  const at = path.toLowerCase();
  const home = folder.toLowerCase();
  return at === home || at.startsWith(`${home}/`);
};

function tagsOf(root: string, path: string): string[] {
  if (!/\.(md|markdown)$/i.test(path)) return [];
  const [text] = readFile(root, path);
  const { values, body } = parseFrontmatter(text);
  return [
    ...propertyTags(values.tags),
    ...body
      .split("\n")
      .flatMap((line) => tagPlaces(line).map(({ tag }) => tag)),
  ].map((tag) => tag.toLowerCase());
}

/** Why AI must not read a file, or nothing when it may. */
export function excludedBy(
  root: string,
  path: string,
  rules: VaultAssistant,
): string | undefined {
  const relative = toPosix(normalizeRelative(path));
  const folder = rules.folders.find((item) => inside(relative, item));
  if (folder) return `the folder “${folder}”`;
  if (!rules.tags.length) return undefined;
  if (!fs.existsSync(resolveInVault(root, relative))) return undefined;
  let tags: string[];
  try {
    tags = tagsOf(root, relative);
  } catch {
    // Its tags can't be read, so it can hold one of the chosen tags.
    return "its properties, which can’t be read";
  }
  const tag = rules.tags.find((item) =>
    tags.some((own) => tagCovers(item, own)),
  );
  return tag ? `the tag #${tag}` : undefined;
}

/** Stops another app from changing a file in a folder that is only for reading. */
export function assertWritable(
  root: string,
  path: string,
  rules = readVaultAssistant(root),
): void {
  const relative = toPosix(normalizeRelative(path));
  const folder = rules.readOnly.find((item) => inside(relative, item));
  if (folder)
    throw assistantError(
      "input",
      `Other apps may read the folder “${folder}”, but not change it.`,
    );
}

/** Stops a request that holds text from a file AI must not read. */
export function assertAllowed(
  root: string,
  paths: readonly string[],
  rules = readVaultAssistant(root),
): void {
  for (const path of new Set(paths.filter(Boolean))) {
    const reason = excludedBy(root, path, rules);
    if (reason)
      throw assistantError(
        "input",
        `“${path}” is kept from AI by ${reason}. Nothing was sent. You can change this in Settings, Assistant.`,
      );
  }
}

/** How the user writes, for tasks that write for them. */
export function styleGuide(root: string, rules: VaultAssistant): string {
  if (!rules.styleNote || excludedBy(root, rules.styleNote, rules)) return "";
  try {
    const [text] = readFile(root, rules.styleNote);
    return parseFrontmatter(text).body.trim().slice(0, STYLE_CHARACTERS);
  } catch {
    // The note is gone. Writing goes on without it.
    return "";
  }
}
