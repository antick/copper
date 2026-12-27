import fs from "node:fs";
import path from "node:path";
import { normalizeAccelerator } from "../../shared/accelerator";
import { normalizeAccent } from "../../shared/accent-color";
import {
  defaultPreferences,
  normalizePreferences,
  type Preferences,
} from "../../shared/preferences";
import { groupFields, type TabGroup } from "../../shared/tab-group";
import { normalizeLayouts, type TabLayout } from "../../shared/tab-layouts";
import {
  normalizeTodayLayout,
  type TodayLayout,
} from "../../shared/today-sections";
import {
  DEFAULT_ATTACHMENT_FOLDER,
  DEFAULT_LIBRARY_FOLDER,
  DEFAULT_TEMPLATES_FOLDER,
  normalizeAttachmentFolder,
  normalizeHiddenFolders,
  normalizeLibraryFolder,
  normalizeTemplatesFolder,
  validateAttachmentFolder,
  validateNoteFolder,
} from "../../src/lib/copper/attachment-folder";
import {
  DEFAULT_EDITOR_TYPOGRAPHY,
  type EditorTypography,
  normalizeEditorTypography,
} from "../../src/lib/copper/editor-typography";
import {
  type FolderStyles,
  normalizeFolderStyles,
} from "../../src/lib/copper/folder-styles";
import {
  type FolderTemplates,
  normalizeFolderTemplates,
} from "../../src/lib/copper/folder-templates";
import {
  normalizePinnedSearches,
  normalizeSavedSearches,
  type SavedSearch,
} from "../../src/lib/copper/saved-searches";
import {
  DEFAULT_ISSUE_ID_PREFIX,
  type IssueColumnId,
  type IssueViewDefinition,
  normalizeIssueColumnWidths,
  normalizeIssueIdPrefix,
  normalizeIssueViews,
  normalizeOrderedIds,
} from "../../src/lib/copper/task-settings";
import { DARK_THEME_IDS, LIGHT_THEME_IDS } from "../../src/lib/copper/themes";
import { atomicWrite } from "./atomic-write";
import { CopperError } from "./errors";

const LIGHT_THEMES = new Set<string>(LIGHT_THEME_IDS);
const DARK_THEMES = new Set<string>(DARK_THEME_IDS);

export interface CopperSettings extends EditorTypography, Preferences {
  theme: string;
  lightTheme: string;
  darkTheme: string;
  tabSize: number;
  wrapping: boolean;
  /** Shows formatting controls over the bottom of a note. */
  formatBar: boolean;
  calculations: boolean;
  spellCheck: boolean;
  /** Downloads daily exchange rates for calculations. */
  currencyRates: boolean;
  /** A hex color that takes the place of the one in the theme, or empty. */
  accentColor: string;
  attachmentFolder: string;
  libraryFolder: string;
  /** Folder with notes that new notes can start from. */
  templatesFolder: string;
  /** Folders left out of the file tree, note lists, search and links. */
  hiddenFolders: string[];
  navigationLayout: string;
  issueIdPrefix: string;
  /** Opens the capture window from any app. Empty when it is off. */
  captureShortcut: string;
  captureCopiedText: boolean;
}

export interface SessionTab {
  group?: TabGroup;
  path: string;
  preview: boolean;
}

export type WorkspaceMode =
  | "notes"
  | "tasks"
  | "journal"
  | "focus"
  | "calendar";
export type TasksView = "list" | "board";
export type TasksDestination =
  | "all"
  | "active"
  | "backlog"
  | "completed"
  | "projects"
  | "review"
  | "waiting"
  | "project";
export type TasksProjectView = "overview" | "issues" | "board";

export interface NotesSplitPane {
  tabs: SessionTab[];
  activePath: string | null;
}

/** Unfocused Notes editor panes in screen order, where the focused pane sits, and pane sizes. */
export interface NotesSplitSession {
  panes: NotesSplitPane[];
  focusedIndex: number;
  sizes: number[] | null;
}

const MAX_NOTES_PANES = 4;

export interface VaultSession {
  tabs: SessionTab[];
  activePath: string | null;
  notesSplit: NotesSplitSession | null;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  favorites: string[];
  workspaceMode: WorkspaceMode;
  tasksView: TasksView;
  tasksProject: string | null;
  tasksDestination: TasksDestination;
  tasksProjectView: TasksProjectView;
  tasksTabs: unknown[];
  activeTasksTabId: string | null;
  tasksProjectOrder: string[];
  tasksPinnedProjects: string[];
  tasksViews: IssueViewDefinition[];
  tasksListColumnWidths: Partial<Record<IssueColumnId, number>>;
  journalView: Record<string, unknown> | null;
  savedSearches: SavedSearch[];
  pinnedSearches: string[];
  folderStyles: FolderStyles;
  folderTemplates: FolderTemplates;
  /** Journal shows a month calendar in place of the activity grid. */
  journalCalendar: boolean;
  todaySections: TodayLayout;
  layouts: TabLayout[];
}

export const defaultSettings: CopperSettings = {
  theme: "system",
  lightTheme: "linen",
  darkTheme: "graphite",
  ...DEFAULT_EDITOR_TYPOGRAPHY,
  tabSize: 2,
  wrapping: true,
  formatBar: true,
  calculations: true,
  spellCheck: true,
  currencyRates: false,
  accentColor: "",
  attachmentFolder: DEFAULT_ATTACHMENT_FOLDER,
  libraryFolder: DEFAULT_LIBRARY_FOLDER,
  templatesFolder: DEFAULT_TEMPLATES_FOLDER,
  hiddenFolders: [],
  navigationLayout: "note-list",
  issueIdPrefix: DEFAULT_ISSUE_ID_PREFIX,
  captureShortcut: "",
  captureCopiedText: false,
  ...defaultPreferences,
};

export function normalizeSettings(
  settings?: Partial<CopperSettings> | null,
): CopperSettings {
  const { windowTransparency: _legacy, ...current } = (settings ??
    {}) as Partial<CopperSettings> & { windowTransparency?: unknown };
  const merged = { ...defaultSettings, ...current };
  return {
    ...merged,
    ...normalizeEditorTypography(merged),
    ...normalizePreferences(merged),
    formatBar: merged.formatBar !== false,
    calculations: merged.calculations !== false,
    spellCheck: merged.spellCheck !== false,
    currencyRates: merged.currencyRates === true,
    accentColor: normalizeAccent(merged.accentColor),
    captureCopiedText: merged.captureCopiedText === true,
    attachmentFolder: normalizeAttachmentFolder(merged.attachmentFolder),
    libraryFolder: normalizeLibraryFolder(merged.libraryFolder),
    templatesFolder: normalizeTemplatesFolder(merged.templatesFolder),
    hiddenFolders: normalizeHiddenFolders(merged.hiddenFolders),
    lightTheme: LIGHT_THEMES.has(merged.lightTheme)
      ? merged.lightTheme
      : defaultSettings.lightTheme,
    darkTheme: DARK_THEMES.has(merged.darkTheme)
      ? merged.darkTheme
      : defaultSettings.darkTheme,
    navigationLayout: merged.navigationLayout === "tree" ? "tree" : "note-list",
    issueIdPrefix: normalizeIssueIdPrefix(merged.issueIdPrefix),
    captureShortcut: normalizeAccelerator(merged.captureShortcut),
  };
}

function normalizeTabs(tabs: unknown): SessionTab[] {
  const byPath = new Map<string, SessionTab>();
  const list = Array.isArray(tabs) ? tabs : [];
  for (const raw of list) {
    const tab =
      typeof raw === "string"
        ? { path: raw, preview: false }
        : raw && typeof raw === "object" && "path" in raw
          ? {
              path: String((raw as { path: string }).path),
              ...groupFields(raw.group),
              preview: (raw as { preview?: boolean }).preview === true,
            }
          : undefined;
    if (!tab?.path) continue;
    const existing = byPath.get(tab.path);
    if (!existing) {
      byPath.set(tab.path, tab);
    } else {
      existing.preview = existing.preview && tab.preview;
    }
  }
  let previewSeen = false;
  return [...byPath.values()].map((tab) => {
    if (!tab.preview || !previewSeen) {
      if (tab.preview) previewSeen = true;
      return tab;
    }
    return { ...tab, preview: false };
  });
}

function normalizeNotesSplit(
  value: unknown,
  focusedTabs: readonly SessionTab[],
): NotesSplitSession | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const list = Array.isArray(raw.panes) ? raw.panes : [];
  const seen = new Set(focusedTabs.map((tab) => tab.path));
  const rawFocus =
    typeof raw.focusedIndex === "number" && Number.isInteger(raw.focusedIndex)
      ? Math.min(list.length, Math.max(0, raw.focusedIndex))
      : 0;
  const panes: NotesSplitPane[] = [];
  let focusedIndex = rawFocus;
  list.forEach((item, index) => {
    const pane =
      item && typeof item === "object" && !Array.isArray(item)
        ? (item as Record<string, unknown>)
        : {};
    const tabs = normalizeTabs(pane.tabs).filter((tab) => !seen.has(tab.path));
    for (const tab of tabs) seen.add(tab.path);
    if (tabs.length === 0 || panes.length >= MAX_NOTES_PANES - 1) {
      if (index < rawFocus) focusedIndex -= 1;
      return;
    }
    const activePath =
      typeof pane.activePath === "string" &&
      tabs.some((tab) => tab.path === pane.activePath)
        ? pane.activePath
        : tabs[0].path;
    panes.push({ tabs, activePath });
  });
  if (panes.length === 0) return null;
  const sizes =
    Array.isArray(raw.sizes) &&
    panes.length === list.length &&
    raw.sizes.length === panes.length + 1 &&
    raw.sizes.every(
      (size) => typeof size === "number" && Number.isFinite(size) && size > 0,
    )
      ? (raw.sizes as number[])
      : null;
  return { panes, focusedIndex, sizes };
}

export function normalizeSession(
  raw?: Partial<VaultSession> | null,
): VaultSession {
  const tabs = normalizeTabs(raw?.tabs);
  const savedSearches = normalizeSavedSearches(raw?.savedSearches);
  const favorites = [...new Set(raw?.favorites ?? [])].filter(
    (item) => typeof item === "string" && item.length > 0,
  );
  const activePath =
    typeof raw?.activePath === "string" &&
    tabs.some((tab) => tab.path === raw.activePath)
      ? raw.activePath
      : null;
  const tasksProject =
    typeof raw?.tasksProject === "string" && raw.tasksProject.length > 0
      ? raw.tasksProject
      : null;
  const destinations: TasksDestination[] = [
    "all",
    "active",
    "backlog",
    "completed",
    "projects",
    "review",
    "waiting",
    "project",
  ];
  const projectViews: TasksProjectView[] = ["overview", "issues", "board"];
  const restoredDestination =
    raw?.tasksDestination && destinations.includes(raw.tasksDestination)
      ? raw.tasksDestination
      : tasksProject
        ? "project"
        : "all";
  return {
    tabs,
    activePath,
    notesSplit: normalizeNotesSplit(raw?.notesSplit, tabs),
    leftCollapsed: raw?.leftCollapsed ?? false,
    rightCollapsed: raw?.rightCollapsed ?? false,
    favorites,
    workspaceMode:
      raw?.workspaceMode === "tasks" ||
      raw?.workspaceMode === "journal" ||
      raw?.workspaceMode === "focus" ||
      raw?.workspaceMode === "calendar"
        ? raw.workspaceMode
        : "notes",
    tasksView: raw?.tasksView === "list" ? "list" : "board",
    tasksProject,
    tasksDestination:
      restoredDestination === "active" ||
      restoredDestination === "backlog" ||
      restoredDestination === "completed"
        ? "all"
        : restoredDestination,
    tasksProjectView:
      raw?.tasksProjectView && projectViews.includes(raw.tasksProjectView)
        ? raw.tasksProjectView
        : raw?.tasksView === "list"
          ? "issues"
          : "board",
    tasksTabs: Array.isArray(raw?.tasksTabs) ? raw.tasksTabs : [],
    activeTasksTabId:
      typeof raw?.activeTasksTabId === "string" ? raw.activeTasksTabId : null,
    tasksProjectOrder: normalizeOrderedIds(raw?.tasksProjectOrder),
    tasksPinnedProjects: normalizeOrderedIds(raw?.tasksPinnedProjects),
    tasksViews: normalizeIssueViews(raw?.tasksViews),
    tasksListColumnWidths: normalizeIssueColumnWidths(
      raw?.tasksListColumnWidths,
    ),
    journalView:
      raw?.journalView &&
      typeof raw.journalView === "object" &&
      !Array.isArray(raw.journalView)
        ? raw.journalView
        : null,
    savedSearches,
    pinnedSearches: normalizePinnedSearches(raw?.pinnedSearches, savedSearches),
    folderStyles: normalizeFolderStyles(raw?.folderStyles),
    folderTemplates: normalizeFolderTemplates(raw?.folderTemplates),
    journalCalendar: raw?.journalCalendar === true,
    todaySections: normalizeTodayLayout(raw?.todaySections),
    layouts: normalizeLayouts(raw?.layouts),
  };
}

export function settingsPath(configDir: string): string {
  return path.join(configDir, "settings.json");
}

export function sessionPath(dataDir: string, vaultId: string): string {
  return path.join(dataDir, "vaults", vaultId, "session.json");
}

export function loadSettings(configDir: string): CopperSettings {
  const file = settingsPath(configDir);
  if (!fs.existsSync(file)) {
    return { ...defaultSettings };
  }
  try {
    return normalizeSettings(
      JSON.parse(fs.readFileSync(file, "utf8")) as Partial<CopperSettings>,
    );
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(
  configDir: string,
  settings: Partial<CopperSettings>,
): void {
  for (const [folder, validate] of [
    [settings.attachmentFolder, validateAttachmentFolder],
    [settings.libraryFolder, validateNoteFolder],
    [settings.templatesFolder, validateNoteFolder],
    ...(settings.hiddenFolders ?? []).map(
      (folder) => [folder, validateAttachmentFolder] as const,
    ),
  ] as const) {
    if (folder === undefined) continue;
    const validation = validate(folder);
    if (!validation.valid) {
      throw CopperError.invalid(validation.message);
    }
  }
  // The command line and other AI apps can read them at any moment.
  atomicWrite(
    settingsPath(configDir),
    JSON.stringify(normalizeSettings(settings), null, 2),
  );
}

export function loadSession(dataDir: string, vaultId: string): VaultSession {
  const file = sessionPath(dataDir, vaultId);
  if (!fs.existsSync(file)) {
    return normalizeSession();
  }
  try {
    return normalizeSession(
      JSON.parse(fs.readFileSync(file, "utf8")) as Partial<VaultSession>,
    );
  } catch {
    return normalizeSession();
  }
}

export function saveSession(
  dataDir: string,
  vaultId: string,
  session: Partial<VaultSession>,
): void {
  const file = sessionPath(dataDir, vaultId);
  atomicWrite(file, JSON.stringify(normalizeSession(session), null, 2));
}
