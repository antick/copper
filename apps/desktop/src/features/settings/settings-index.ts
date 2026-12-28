import type { SettingsPath } from "@/features/settings/settings-layout";

export interface SettingEntry {
  page: SettingsPath;
  /** The label of the row or section, as the page shows it. */
  label: string;
  /** Other words people may type for it. */
  words?: string;
}

/**
 * Settings by name. A test compares this list with the pages, so a new row
 * can't be forgotten here.
 */
export const SETTINGS_INDEX: readonly SettingEntry[] = [
  { page: "/settings/appearance", label: "Color mode", words: "dark light" },
  { page: "/settings/appearance", label: "Accent color", words: "highlight" },
  { page: "/settings/appearance", label: "Light themes", words: "palette" },
  { page: "/settings/appearance", label: "Dark themes", words: "palette" },
  { page: "/settings/editor", label: "Font face", words: "typeface family" },
  { page: "/settings/editor", label: "Font size", words: "text bigger" },
  { page: "/settings/editor", label: "Line spacing", words: "line height" },
  { page: "/settings/editor", label: "Tab size", words: "indent spaces" },
  { page: "/settings/editor", label: "Wrap long lines", words: "word wrap" },
  { page: "/settings/editor", label: "Format bar", words: "toolbar" },
  {
    page: "/settings/editor",
    label: "Bar over selected text",
    words: "floating toolbar bubble",
  },
  {
    page: "/settings/editor",
    label: "Daily word goal",
    words: "streak count target",
  },
  { page: "/settings/editor", label: "Vim keys", words: "modal vi" },
  { page: "/settings/editor", label: "Calculations", words: "sums math" },
  { page: "/settings/editor", label: "Currency rates", words: "money euro" },
  {
    page: "/settings/editor",
    label: "Check spelling",
    words: "spell check dictionary",
  },
  { page: "/settings/editor", label: "Text width", words: "line length" },
  { page: "/settings/editor", label: "Code size", words: "monospace" },
  { page: "/settings/editor", label: "Justified text", words: "align hyphens" },
  {
    page: "/settings/appearance",
    label: "Reduce motion",
    words: "animation accessibility",
  },
  {
    page: "/settings/advanced",
    label: "Settings in one file",
    words: "export import transfer backup",
  },
  {
    page: "/settings/files",
    label: "Attachment folder",
    words: "images pictures",
  },
  {
    page: "/settings/files",
    label: "Make large pictures smaller",
    words: "compress resize images webp",
  },
  { page: "/settings/files", label: "Show every file", words: "all types" },
  { page: "/settings/files", label: "Show file extensions", words: "md names" },
  { page: "/settings/files", label: "Follow .gitignore", words: "git ignore" },
  { page: "/settings/files", label: "Library folder", words: "pdf" },
  {
    page: "/settings/files",
    label: "Dark PDF pages",
    words: "night invert reader",
  },
  { page: "/settings/files", label: "Templates folder", words: "template" },
  {
    page: "/settings/files",
    label: "Hide these folders",
    words: "hidden exclude",
  },
  {
    page: "/settings/workspace",
    label: "Browse files with",
    words: "navigation layout tree",
  },
  {
    page: "/settings/workspace",
    label: "Folder for calendars",
    words: "events ics",
  },
  {
    page: "/settings/workspace",
    label: "Remind me of events",
    words: "notification reminder",
  },
  {
    page: "/settings/workspace",
    label: "Tell me about due work at",
    words: "notification reminder overdue",
  },
  {
    page: "/settings/workspace",
    label: "Folder for daily notes",
    words: "today",
  },
  { page: "/settings/workspace", label: "Name of a daily note", words: "date" },
  { page: "/settings/workspace", label: "Template for daily notes" },
  {
    page: "/settings/workspace",
    label: "Floating note shortcut",
    words: "overlay sticky",
  },
  {
    page: "/settings/workspace",
    label: "Start with the computer",
    words: "login autostart boot",
  },
  {
    page: "/settings/workspace",
    label: "Hide from screen sharing",
    words: "privacy screenshot",
  },
  { page: "/settings/workspace", label: "Shortcut", words: "quick capture" },
  { page: "/settings/workspace", label: "Start with copied text" },
  { page: "/settings/workspace", label: "Command", words: "terminal cli" },
  { page: "/settings/workspace", label: "Issue identifier", words: "prefix" },
  {
    page: "/settings/search",
    label: "Words that mean the same",
    words: "synonyms",
  },
  { page: "/settings/search", label: "Rebuild search index" },
  {
    page: "/settings/assistant",
    label: "Assistant",
    words: "ai chatgpt claude ollama api key model provider recap",
  },
  {
    page: "/settings/assistant",
    label: "Show each request first",
    words: "preview ai privacy",
  },
  {
    page: "/settings/assistant",
    label: "Ask a question about each note",
    words: "review remember ai",
  },
  {
    page: "/settings/assistant",
    label: "Let other apps use your notes and issues",
    words: "mcp server agents",
  },
  { page: "/settings/hotkeys", label: "Hotkeys", words: "keyboard shortcuts" },
  {
    page: "/settings/advanced",
    label: "About & Diagnostics",
    words: "update what is new",
  },
  { page: "/settings/advanced", label: "Version" },
  { page: "/settings/advanced", label: "Platform" },
];

export function findSettings(text: string): SettingEntry[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const starts = (entry: SettingEntry) =>
    entry.label.toLowerCase().startsWith(words[0]) ? 0 : 1;
  return SETTINGS_INDEX.filter((entry) => {
    const said = `${entry.label} ${entry.words ?? ""}`.toLowerCase();
    return words.every((word) => said.includes(word));
  }).sort((a, b) => starts(a) - starts(b));
}

/** Scrolls to a setting once its page shows, and marks it for a moment. */
export function showSetting(label: string, tries = 20) {
  const row = document.querySelector<HTMLElement>(
    `[data-setting="${CSS.escape(label)}"]`,
  );
  if (!row) {
    if (tries) window.setTimeout(() => showSetting(label, tries - 1), 50);
    return;
  }
  row.scrollIntoView({ block: "center" });
  row.classList.add("copper-setting-found");
  window.setTimeout(() => row.classList.remove("copper-setting-found"), 1600);
}
