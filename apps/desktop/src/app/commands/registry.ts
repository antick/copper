import { shortcutChanges } from "@/features/shortcuts/shortcut-store";
import { guessPlatform } from "@/lib/copper/platform";
import { isMacPlatform } from "@/lib/platform";
import { keyLabel, keyOfEvent } from "../../../shared/key-names";

export type CommandId =
  | "new-note"
  | "add-pdf-to-library"
  | "clip-web-page"
  | "quick-capture"
  | "new-board"
  | "new-sketch"
  | "board-from-outline"
  | "new-note-from-template"
  | "new-view"
  | "quiet-writing"
  | "stay-on-top"
  | "assistant-rewrite"
  | "open-vault"
  | "quick-open"
  | "global-search"
  | "command-palette"
  | "save"
  | "close-tab"
  | "next-tab"
  | "previous-tab"
  | "recent-tab"
  | "reopen-tab"
  | "close-other-tabs"
  | "close-tabs-right"
  | "toggle-left-sidebar"
  | "toggle-right-sidebar"
  | "toggle-live-preview"
  | "rename-file"
  | "lock-file"
  | "unlock-file"
  | "show-locks"
  | "search-in-file"
  | "settings"
  | "publish-vault-git"
  | "toggle-tasks"
  | "open-focus"
  | "toggle-journal"
  | "toggle-calendar"
  | "new-journal-entry"
  | "new-issue"
  | "new-project"
  | "set-issue-status"
  | "set-issue-priority"
  | "set-issue-labels"
  | "next-issue"
  | "previous-issue"
  | "toggle-tasks-view"
  | "note-history"
  | "open-todos"
  | "open-waiting"
  | "review-projects"
  | "open-review"
  | "toggle-review"
  | "daily-week"
  | "open-reading-list"
  | "read-aloud"
  | "remove-speech-model"
  | "open-link-map"
  | "note-map"
  | "open-properties"
  | "random-note"
  | "unused-images"
  | "keyboard-shortcuts"
  | "tab-layouts"
  | "check-vault"
  | "getting-started"
  | "record-sound"
  | "open-note-window"
  | "float-note"
  | "daily-note"
  | "previous-daily-note"
  | "next-daily-note"
  | "private-mode"
  | "export-note-pdf"
  | "export-note-html"
  | "open-to-side"
  | "focus-other-pane"
  | "close-editor-pane"
  | "close-split"
  | "assistant-summarize"
  | "assistant-explain"
  | "assistant-organize"
  | "assistant-links"
  | "assistant-ask"
  | "assistant-ideas"
  | "assistant-draft"
  | "assistant-edit"
  | "assistant-diagram"
  | "assistant-settings";

export interface CommandDefinition {
  id: CommandId;
  label: string;
  shortcut: { mac: string; default: string };
}

export const commandDefinitions: CommandDefinition[] = [
  {
    id: "new-note",
    label: "New note",
    shortcut: { mac: "⌘N", default: "Ctrl+N" },
  },
  {
    id: "open-vault",
    label: "Open Vault",
    shortcut: { mac: "⌘O", default: "Ctrl+O" },
  },
  {
    id: "quick-open",
    label: "Quick open",
    shortcut: { mac: "⌘P", default: "Ctrl+P" },
  },
  {
    id: "global-search",
    label: "Search Vault",
    shortcut: { mac: "⇧⌘F", default: "Ctrl+Shift+F" },
  },
  {
    id: "command-palette",
    label: "Command palette",
    shortcut: { mac: "⌘K", default: "Ctrl+K" },
  },
  { id: "save", label: "Save", shortcut: { mac: "⌘S", default: "Ctrl+S" } },
  {
    id: "close-tab",
    label: "Close tab",
    shortcut: { mac: "⌘W", default: "Ctrl+W" },
  },
  {
    id: "next-tab",
    label: "Next tab",
    shortcut: { mac: "⇧⌘]", default: "Ctrl+PageDown" },
  },
  {
    id: "previous-tab",
    label: "Previous tab",
    shortcut: { mac: "⇧⌘[", default: "Ctrl+PageUp" },
  },
  {
    id: "recent-tab",
    label: "Switch to a recent tab",
    shortcut: { mac: "⌃Tab", default: "Ctrl+Tab" },
  },
  {
    id: "reopen-tab",
    label: "Reopen closed tab",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "close-other-tabs",
    label: "Close other tabs",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "close-tabs-right",
    label: "Close tabs to the right",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "toggle-left-sidebar",
    label: "Toggle left sidebar",
    shortcut: { mac: "⌘B", default: "Ctrl+B" },
  },
  {
    id: "toggle-right-sidebar",
    label: "Toggle right sidebar",
    shortcut: { mac: "⇧⌘B", default: "Ctrl+Shift+B" },
  },
  {
    id: "toggle-live-preview",
    label: "Toggle Live Preview",
    shortcut: { mac: "⌘/", default: "Ctrl+/" },
  },
  {
    id: "rename-file",
    label: "Rename file",
    shortcut: { mac: "F2", default: "F2" },
  },
  { id: "lock-file", label: "Lock file", shortcut: { mac: "", default: "" } },
  {
    id: "unlock-file",
    label: "Unlock file",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "show-locks",
    label: "Show locked files and folders",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "search-in-file",
    label: "Search in file",
    shortcut: { mac: "⌘F", default: "Ctrl+F" },
  },
  {
    id: "settings",
    label: "Settings",
    shortcut: { mac: "⌘,", default: "Ctrl+," },
  },
  {
    id: "publish-vault-git",
    label: "Push vault to GitHub",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "toggle-tasks",
    label: "Switch to Tasks",
    shortcut: { mac: "⇧⌘T", default: "Ctrl+Shift+T" },
  },
  {
    id: "open-focus",
    label: "Open Focus timer",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "toggle-calendar",
    label: "Toggle Calendar",
    shortcut: { mac: "⌥⌘C", default: "Ctrl+Alt+C" },
  },
  {
    id: "toggle-journal",
    label: "Switch to Journal",
    shortcut: { mac: "⇧⌘J", default: "Ctrl+Shift+J" },
  },
  {
    id: "new-journal-entry",
    label: "New Journal entry",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "new-issue",
    label: "New issue",
    shortcut: { mac: "C", default: "C" },
  },
  {
    id: "new-project",
    label: "New project",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "set-issue-status",
    label: "Set issue status",
    shortcut: { mac: "S", default: "S" },
  },
  {
    id: "set-issue-priority",
    label: "Set issue priority",
    shortcut: { mac: "P", default: "P" },
  },
  {
    id: "set-issue-labels",
    label: "Set issue labels",
    shortcut: { mac: "L", default: "L" },
  },
  {
    id: "next-issue",
    label: "Next issue",
    shortcut: { mac: "J", default: "J" },
  },
  {
    id: "previous-issue",
    label: "Previous issue",
    shortcut: { mac: "K", default: "K" },
  },
  {
    id: "toggle-tasks-view",
    label: "Toggle issue list and board",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "note-history",
    label: "Version history",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "open-todos",
    label: "Open To-dos",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "open-waiting",
    label: "Open what waits on you",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "review-projects",
    label: "Review projects",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "open-review",
    label: "Open notes to review",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "toggle-review",
    label: "Add this note to review or take it out",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "daily-week",
    label: "Open week of daily notes",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "remove-speech-model",
    label: "Remove the downloaded speech model",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "read-aloud",
    label: "Read this note aloud",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "open-reading-list",
    label: "Open reading list",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "open-link-map",
    label: "Open map of the Vault",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "note-map",
    label: "Show or hide map of this note",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "open-properties",
    label: "Open all properties",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "random-note",
    label: "Open a random note",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "check-vault",
    label: "Check this Vault…",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "getting-started",
    label: "Open the getting started note",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "record-sound",
    label: "Record sound in this note",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "tab-layouts",
    label: "Tab layouts…",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "open-note-window",
    label: "Open note in a new window",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "float-note",
    label: "Float this note over other apps",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "daily-note",
    label: "Open today's note",
    shortcut: { mac: "⌥⌘T", default: "Ctrl+Alt+D" },
  },
  {
    id: "previous-daily-note",
    label: "Previous daily note",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "next-daily-note",
    label: "Next daily note",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "private-mode",
    label: "Private mode",
    shortcut: { mac: "⌥⌘P", default: "Ctrl+Alt+P" },
  },
  {
    id: "keyboard-shortcuts",
    label: "Keyboard shortcuts",
    shortcut: { mac: "⇧⌘/", default: "Ctrl+Shift+/" },
  },
  {
    id: "unused-images",
    label: "Find unused images…",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "export-note-pdf",
    label: "Export note as PDF",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "export-note-html",
    label: "Export note as HTML",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "new-board",
    label: "New board",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "board-from-outline",
    label: "New board from outline",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "new-sketch",
    label: "New sketch",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "new-note-from-template",
    label: "New note from template…",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "new-view",
    label: "New view…",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "quiet-writing",
    label: "Quiet writing",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "stay-on-top",
    label: "Stay on top of other windows",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "assistant-rewrite",
    label: "Rewrite selection with AI…",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "add-pdf-to-library",
    label: "Add PDF to Library…",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "clip-web-page",
    label: "Clip web page…",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "quick-capture",
    label: "Quick capture",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "open-to-side",
    label: "Open note to the side",
    shortcut: { mac: "⌘\\", default: "Ctrl+\\" },
  },
  {
    id: "focus-other-pane",
    label: "Focus next editor pane",
    shortcut: { mac: "⇧⌘\\", default: "Ctrl+Shift+\\" },
  },
  {
    id: "close-editor-pane",
    label: "Close editor pane",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "close-split",
    label: "Close split",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "assistant-summarize",
    label: "Summarize with AI",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "assistant-explain",
    label: "Explain selection with AI",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "assistant-organize",
    label: "Suggest tags, folder and issues with AI",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "assistant-diagram",
    label: "Draw note as board with AI",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "assistant-links",
    label: "Summarize web links with AI",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "assistant-ask",
    label: "Ask your notes",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "assistant-ideas",
    label: "Think further with AI",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "assistant-draft",
    label: "Write a draft with AI",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "assistant-edit",
    label: "Edit this note with AI",
    shortcut: { mac: "", default: "" },
  },
  {
    id: "assistant-settings",
    label: "AI assistant settings",
    shortcut: { mac: "", default: "" },
  },
];

const handlers = new Map<CommandId, () => void>();

export function registerCommand(id: CommandId, handler: () => void) {
  handlers.set(id, handler);
  return () => {
    handlers.delete(id);
  };
}

export function runCommand(id: CommandId) {
  handlers.get(id)?.();
}

export function shortcutLabel(
  definition: CommandDefinition,
  platform?: string,
) {
  const chosen = shortcutChanges()[definition.id];
  if (chosen !== undefined) return keyLabel(chosen, isMacPlatform(platform));
  return platform === "macos"
    ? definition.shortcut.mac
    : definition.shortcut.default;
}

/** Keys that commands start with. A command can have more than one. */
const FIRST_KEYS: Partial<Record<CommandId, readonly string[]>> = {
  "rename-file": ["F2"],
  "new-note": ["Mod-n"],
  "open-vault": ["Mod-o"],
  "quick-open": ["Mod-p"],
  "command-palette": ["Mod-k"],
  "global-search": ["Mod-Shift-f"],
  save: ["Mod-s"],
  "close-tab": ["Mod-w"],
  "toggle-left-sidebar": ["Mod-b"],
  "toggle-right-sidebar": ["Mod-Shift-b"],
  "toggle-live-preview": ["Mod-/"],
  settings: ["Mod-,"],
  "toggle-tasks": ["Mod-Shift-t"],
  "toggle-journal": ["Mod-Shift-j"],
  "toggle-calendar": ["Mod-Alt-c"],
  // Notes shows its recent tabs before Tab gets here.
  "next-tab": ["Mod-Shift-]", "Mod-PageDown", "Mod-Tab"],
  "previous-tab": ["Mod-Shift-[", "Mod-PageUp", "Mod-Shift-Tab"],
  "open-to-side": ["Mod-\\"],
  "focus-other-pane": ["Mod-Shift-\\"],
  "keyboard-shortcuts": ["Mod-Shift-/", "F1"],
  // macOS shows and hides its Dock with the first one.
  "daily-note": isMacPlatform(guessPlatform()) ? ["Mod-Alt-t"] : ["Mod-Alt-d"],
  "private-mode": ["Mod-Alt-p"],
};

export const firstKeysOf = (id: CommandId): readonly string[] =>
  FIRST_KEYS[id] ?? [];

export function commandFromKeyboard(
  event: KeyboardEvent,
): CommandId | undefined {
  const pressed = keyOfEvent(event);
  if (!pressed) return undefined;
  const changes = shortcutChanges();
  // A key the user chose wins over one that a command starts with.
  const chosen = commandDefinitions.find(({ id }) => changes[id] === pressed);
  return (
    chosen ??
    commandDefinitions.find(
      ({ id }) => !(id in changes) && firstKeysOf(id).includes(pressed),
    )
  )?.id;
}
