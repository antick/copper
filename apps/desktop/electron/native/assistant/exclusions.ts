import fs from "node:fs";
import { isDeepStrictEqual } from "node:util";
import {
  isTag,
  propertyTags,
  tagCovers,
  tagPlaces,
} from "../../../shared/tags";
import { ARCHIVE_DIR } from "../../../shared/task-paths";
import {
  cleanVaultAssistant,
  type VaultAssistant,
} from "../../../shared/vault-assistant";
import { readFile } from "../files/service";
import { parseFrontmatter } from "../markdown/frontmatter";
import {
  folderAround,
  isWithin,
  normalizeRelative,
  resolveInVault,
  toPosix,
} from "../path";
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

/** The rules, or nothing when they are damaged. Then AI gets no note at all. */
function rulesToFollow(root: string): VaultAssistant | undefined {
  try {
    return readVaultAssistant(root);
  } catch {
    return undefined;
  }
}

/**
 * Renames a file or folder, and the rules that name it. The new name is
 * protected before the rename and the old one until after it, so no note is
 * open to AI in between. When the rules can't be saved, nothing is renamed.
 */
export function renamingWithRules<Result>(
  root: string,
  fromInput: string,
  toInput: string,
  rename: () => Result,
): Result {
  const before = rulesToFollow(root);
  if (!before) return rename();
  const from = toPosix(normalizeRelative(fromInput));
  const to = toPosix(normalizeRelative(toInput));
  const moved = (place: string) =>
    place && isWithin(place, from)
      ? [to, ...place.split("/").slice(from.split("/").length)].join("/")
      : place;
  /** Notes that went to Archive before stay there under the old name. */
  const hasArchived = (folder: string) =>
    fs.existsSync(resolveInVault(root, `${ARCHIVE_DIR}/${folder}`));
  const follow = (folders: string[]) => [
    ...new Set(
      folders.flatMap((folder) =>
        moved(folder) !== folder && hasArchived(folder)
          ? [moved(folder), folder]
          : [moved(folder)],
      ),
    ),
  ];
  const after: VaultAssistant = {
    ...before,
    folders: follow(before.folders),
    readOnly: follow(before.readOnly),
    styleNote: moved(before.styleNote),
  };
  if (isDeepStrictEqual(before, after)) return rename();
  writeVaultAssistant(root, {
    ...after,
    folders: [...after.folders, ...before.folders],
    readOnly: [...after.readOnly, ...before.readOnly],
  });
  let rules = before;
  try {
    const result = rename();
    rules = after;
    return result;
  } finally {
    try {
      writeVaultAssistant(root, rules);
    } catch {
      // Both names stay protected, which is safe.
    }
  }
}

/**
 * Protects the new name of a tag too. The old one stays, because notes in
 * Archive and hidden folders keep it.
 */
export function followTagRename(root: string, from: string, to: string): void {
  const rules = rulesToFollow(root);
  if (!rules || !isTag(to)) return;
  const added = rules.tags.flatMap((tag) =>
    tagCovers(from, tag)
      ? [to + tag.slice(from.length)]
      : tagCovers(tag, from)
        ? [to]
        : [],
  );
  const missing = added.filter(
    (tag) => !rules.tags.some((rule) => tagCovers(rule, tag)),
  );
  if (missing.length)
    writeVaultAssistant(root, { ...rules, tags: [...rules.tags, ...missing] });
}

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
  const folder = folderAround(root, relative, rules.folders);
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
  const folder = folderAround(root, path, rules.readOnly);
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
