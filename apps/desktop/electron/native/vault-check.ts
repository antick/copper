/** Looks at a Vault that another app made: what works, and what to bring over. */
import fs from "node:fs";
import path from "node:path";
import { createNoteResolver } from "../../shared/link-resolver";
import { mapOutsideInlineCode } from "../../shared/markdown-code";
import { wikiLinkParts } from "../../shared/note-links";
import type { FoundSetting, VaultReport } from "../../shared/vault-report";
import { validateAttachmentFolder } from "../../src/lib/copper/attachment-folder";
import { MAX_SUPPORTED_FILE_SIZE } from "./constants";
import { isUtf8 } from "./files/classification";

const SHOWN = 20;
/** The folder where the other app keeps its settings. */
const OTHER_CONFIG = ".obsidian";
/** Blocks that only add-ons of the other app can draw. */
const FOREIGN =
  /^\s*(?:`{3,}|~{3,})\s*(dataview|dataviewjs|tasks|button|tracker|leaflet|chart|admonition|ad-[\w-]+)\s*$/im;

function filesOf(root: string): string[] {
  return fs
    .readdirSync(root, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path
        .relative(root, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join("/"),
    )
    .filter(
      (file) =>
        !file
          .split("/")
          .some((part) => part.startsWith(".") || part === "node_modules"),
    )
    .sort();
}

function readJson(root: string, name: string): Record<string, unknown> {
  try {
    const file = path.join(root, OTHER_CONFIG, name);
    if (fs.statSync(file).size > 1024 * 1024) return {};
    const value: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const folder = (value: unknown) => {
  const checked = validateAttachmentFolder(text(value));
  return checked.valid ? checked.folder : "";
};

/** Date patterns that mean the same in both apps. */
const DATE_WORDS = /YYYY|MMMM|MM|DD|dddd|D/g;

export function foundSettings(root: string): {
  settings: FoundSetting[];
  favorites: string[];
} {
  const app = readJson(root, "app.json");
  const looks = readJson(root, "appearance.json");
  const daily = readJson(root, "daily-notes.json");
  const templates = readJson(root, "templates.json");
  const settings: FoundSetting[] = [];
  const add = (
    name: FoundSetting["name"],
    label: string,
    value: FoundSetting["value"],
    shown = String(value),
  ) => settings.push({ name, label, value, shown });
  const attachments = folder(app.attachmentFolderPath);
  if (attachments && !text(app.attachmentFolderPath).startsWith("."))
    add("attachmentFolder", "Attachments folder", attachments);
  const place = folder(templates.folder);
  if (place) add("templatesFolder", "Templates folder", place);
  if (folder(daily.folder))
    add("dailyFolder", "Folder for daily notes", folder(daily.folder));
  const format = text(daily.format);
  if (format && !/[A-Za-z]/.test(format.replace(DATE_WORDS, "")))
    add("dailyName", "Name of a daily note", format);
  const template = text(daily.template);
  if (template)
    add(
      "dailyTemplate",
      "Template for daily notes",
      /\.md$/i.test(template) ? template : `${template}.md`,
    );
  if (typeof app.vimMode === "boolean" && app.vimMode)
    add("vimKeys", "Vim keys", true, "On");
  if (typeof app.spellcheck === "boolean")
    add(
      "spellCheck",
      "Check spelling",
      app.spellcheck,
      app.spellcheck ? "On" : "Off",
    );
  if (app.readableLineLength === false)
    add("textWidth", "Text width", 0, "Fills the pane");
  if (
    typeof looks.baseFontSize === "number" &&
    looks.baseFontSize >= 11 &&
    looks.baseFontSize <= 32
  )
    add("fontSize", "Font size", looks.baseFontSize);
  if (/^#[0-9a-f]{6}$/i.test(text(looks.accentColor)))
    add("accentColor", "Accent color", text(looks.accentColor).toLowerCase());
  const favorites: string[] = [];
  const collect = (items: unknown): void => {
    if (!Array.isArray(items)) return;
    for (const item of items as Record<string, unknown>[]) {
      if (item?.type === "group") collect(item.items);
      const file = text(item?.path);
      if (
        item?.type === "file" &&
        /\.md$/i.test(file) &&
        !file.split("/").includes("..") &&
        fs.existsSync(path.join(root, file))
      )
        favorites.push(file);
    }
  };
  collect(readJson(root, "bookmarks.json").items);
  return { settings, favorites: [...new Set(favorites)] };
}

export function checkVault(root: string): VaultReport {
  const files = filesOf(root);
  const notes = files.filter((file) => /\.(md|markdown)$/i.test(file));
  const resolve = createNoteResolver(
    notes.map((file) => ({
      path: file,
      title: path.basename(file).replace(/\.(md|markdown)$/i, ""),
    })),
  );
  const names = new Set(files.map((file) => file.toLowerCase()));
  const found: Record<string, string[]> = {
    large: [],
    encoding: [],
    clash: [],
    links: [],
    foreign: [],
    comments: [],
    scripts: [],
  };
  const seen = new Map<string, string>();
  for (const file of files) {
    const key = file.toLowerCase();
    if (seen.has(key)) found.clash?.push(file);
    else seen.set(key, file);
  }
  for (const note of notes) {
    const absolute = path.join(root, note);
    if (fs.statSync(absolute).size > MAX_SUPPORTED_FILE_SIZE) {
      found.large?.push(note);
      continue;
    }
    const bytes = fs.readFileSync(absolute);
    if (!isUtf8(bytes)) {
      found.encoding?.push(note);
      continue;
    }
    const contents = bytes.toString("utf8");
    if (FOREIGN.test(contents)) found.foreign?.push(note);
    if (/<%[\s\S]*?%>/.test(contents)) found.scripts?.push(note);
    if (/%%[^%\n]+%%/.test(contents)) found.comments?.push(note);
    let broken = false;
    if (contents.includes("[["))
      mapOutsideInlineCode(contents, (part) => {
        for (const [, inner = ""] of part.matchAll(/\[\[([^[\]\n]+)\]\]/g)) {
          const target = wikiLinkParts(inner).note;
          if (
            target &&
            !resolve(target) &&
            !names.has(target.toLowerCase()) &&
            ![...(/\.\w{2,5}$/.test(target) ? names : [])].some((name) =>
              name.endsWith(`/${target.toLowerCase()}`),
            )
          )
            broken = true;
        }
        return part;
      });
    if (broken) found.links?.push(note);
  }
  const labels: Record<string, string> = {
    large: "Larger than 25 MB, so Copper can’t open them",
    encoding: "Not in UTF-8. Copper shows them and can convert them",
    clash:
      "Names that differ only in capital letters. Some systems see one file",
    links: "Notes with links to notes that don’t exist yet",
    foreign: "Blocks of add-ons, which Copper shows as code",
    scripts: "Template commands of an add-on, which Copper shows as text",
    comments: "Comments between %% signs, which Copper shows as text",
  };
  return {
    notes: notes.length,
    others: files.length - notes.length,
    findings: Object.entries(found)
      .filter(([, paths]) => paths.length)
      .map(([kind, paths]) => ({
        label: labels[kind] ?? kind,
        count: paths.length,
        paths: paths.slice(0, SHOWN),
      })),
    ...foundSettings(root),
  };
}

export const hasOtherSettings = (root: string) => {
  const { settings, favorites } = foundSettings(root);
  return settings.length + favorites.length > 0;
};
