import {
  DEFAULT_TEMPLATES_FOLDER,
  normalizeHiddenFolders,
  normalizeTemplatesFolder,
} from "@/lib/copper/attachment-folder";
import {
  DEFAULT_EDITOR_TYPOGRAPHY,
  type EditorTypography,
  normalizeEditorTypography,
} from "@/lib/copper/editor-typography";
import {
  type FolderStyles,
  normalizeFolderStyles,
} from "@/lib/copper/folder-styles";
import { copperInvoke } from "@/lib/copper/invoke";
import {
  normalizePinnedSearches,
  normalizeSavedSearches,
  type SavedSearch,
} from "@/lib/copper/saved-searches";
import {
  DEFAULT_ISSUE_ID_PREFIX,
  type IssueColumnId,
  type IssueViewDefinition,
  normalizeIssueColumnWidths,
  normalizeIssueIdPrefix,
  normalizeIssueViews,
  normalizeOrderedIds,
} from "@/lib/copper/task-settings";
import {
  type DarkThemeId,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  isDarkThemeId,
  isLightThemeId,
  type LightThemeId,
} from "@/lib/copper/themes";
import { normalizeAccelerator } from "../../../shared/accelerator";
import { normalizeAccent } from "../../../shared/accent-color";
import { isJournalTagPath } from "../../../shared/journal";
import {
  defaultPreferences,
  normalizePreferences,
  type Preferences,
} from "../../../shared/preferences";
import { groupFields, type TabGroup } from "../../../shared/tab-group";
import { normalizeLayouts, type TabLayout } from "../../../shared/tab-layouts";
import {
  normalizeTodayLayout,
  type TodayLayout,
} from "../../../shared/today-sections";
import {
  type FolderTemplates,
  normalizeFolderTemplates,
} from "./folder-templates";

export type NavigationLayout = "note-list" | "tree";

export interface CopperSettings extends EditorTypography, Preferences {
  theme: "light" | "dark" | "system";
  lightTheme: LightThemeId;
  darkTheme: DarkThemeId;
  tabSize: number;
  wrapping: boolean;
  /** Shows formatting controls over the bottom of a note. */
  formatBar: boolean;
  /** Offers answers to sums in notes and keeps them right. */
  calculations: boolean;
  spellCheck: boolean;
  currencyRates: boolean;
  accentColor: string;
  attachmentFolder: string;
  libraryFolder: string;
  /** Folder with notes that new notes can start from. */
  templatesFolder: string;
  /** Folders left out of the file tree, note lists, search and links. */
  hiddenFolders: string[];
  navigationLayout: NavigationLayout;
  issueIdPrefix: string;
  /** Opens the capture window from any app. Empty when it is off. */
  captureShortcut: string;
  /** Quick capture starts with the text on the clipboard. */
  captureCopiedText: boolean;
}

export interface SessionTab {
  group?: TabGroup;
  path: string;
  preview: boolean;
}

/** Inputs accepted while reading sessions written by older Copper versions. */
export type SessionTabInput =
  | string
  | {
      path: string;
      preview?: boolean;
      group?: TabGroup;
    };

export type WorkspaceMode =
  | "notes"
  | "tasks"
  | "journal"
  | "focus"
  | "calendar";
export type JournalView = "all" | "today" | "pinned" | "open" | "archived";
export const JOURNAL_VIEWS: readonly JournalView[] = [
  "all",
  "today",
  "pinned",
  "open",
  "archived",
];

export type JournalTarget =
  | { kind: "view"; view: JournalView }
  | { kind: "tag"; tag: string }
  | { kind: "day"; day: string };

/** The Journal view on screen and its back and forward history. */
export interface JournalNavigation {
  target: JournalTarget;
  back: JournalTarget[];
  forward: JournalTarget[];
}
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

export type TasksTabTarget =
  | {
      kind: "destination";
      destination: Exclude<TasksDestination, "project">;
      view: TasksView;
    }
  | { kind: "project"; project: string; view: TasksProjectView }
  /** A view that the user saved. */
  | { kind: "view"; id: string; view: TasksView }
  | { kind: "issue"; issue: string };

export interface TasksSessionTab {
  id: string;
  target: TasksTabTarget;
  back: TasksTabTarget[];
  forward: TasksTabTarget[];
  preview: boolean;
}

export type TasksSessionTabInput = Partial<TasksSessionTab> & {
  target?: unknown;
  back?: unknown;
  forward?: unknown;
};

/** One unfocused Notes editor pane of a split. */
export interface NotesSplitPane {
  tabs: SessionTab[];
  activePath: string | null;
}

/**
 * The unfocused Notes editor panes in screen order, the focused pane's screen
 * position, and each pane's share of the editor width.
 */
export interface NotesSplitSession {
  panes: NotesSplitPane[];
  focusedIndex: number;
  sizes: number[] | null;
}

/** The most Notes editor panes shown side by side, the focused one included. */
export const MAX_NOTES_PANES = 4;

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
  tasksTabs: TasksSessionTab[];
  activeTasksTabId: string | null;
  tasksProjectOrder: string[];
  tasksPinnedProjects: string[];
  tasksViews: IssueViewDefinition[];
  tasksListColumnWidths: Partial<Record<IssueColumnId, number>>;
  journalView: JournalNavigation;
  savedSearches: SavedSearch[];
  pinnedSearches: string[];
  folderStyles: FolderStyles;
  folderTemplates: FolderTemplates;
  /** Journal shows a month calendar in place of the activity grid. */
  journalCalendar: boolean;
  todaySections: TodayLayout;
  layouts: TabLayout[];
}

export interface UnnormalizedVaultSession {
  tabs?: readonly SessionTabInput[] | null;
  activePath?: string | null;
  notesSplit?: unknown;
  leftCollapsed?: boolean;
  rightCollapsed?: boolean;
  favorites?: readonly string[] | null;
  workspaceMode?: WorkspaceMode | null;
  tasksView?: TasksView | null;
  tasksProject?: string | null;
  tasksDestination?: TasksDestination | null;
  tasksProjectView?: TasksProjectView | null;
  tasksTabs?: readonly TasksSessionTabInput[] | null;
  activeTasksTabId?: string | null;
  tasksProjectOrder?: readonly string[] | null;
  tasksPinnedProjects?: readonly string[] | null;
  tasksViews?: readonly IssueViewDefinition[] | null;
  tasksListColumnWidths?: Partial<Record<IssueColumnId, number>> | null;
  journalView?: unknown;
  savedSearches?: unknown;
  pinnedSearches?: unknown;
  folderStyles?: unknown;
  folderTemplates?: unknown;
  journalCalendar?: unknown;
  todaySections?: unknown;
  layouts?: unknown;
}

export const defaultSettings: CopperSettings = {
  theme: "system",
  lightTheme: DEFAULT_LIGHT_THEME,
  darkTheme: DEFAULT_DARK_THEME,
  ...DEFAULT_EDITOR_TYPOGRAPHY,
  tabSize: 2,
  wrapping: true,
  formatBar: true,
  calculations: true,
  spellCheck: true,
  currencyRates: false,
  accentColor: "",
  attachmentFolder: "attachments",
  libraryFolder: "Library/Inbox",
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
  const merged = { ...defaultSettings, ...(settings ?? {}) };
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
    templatesFolder: normalizeTemplatesFolder(merged.templatesFolder),
    hiddenFolders: normalizeHiddenFolders(merged.hiddenFolders),
    lightTheme: isLightThemeId(settings?.lightTheme)
      ? settings.lightTheme
      : DEFAULT_LIGHT_THEME,
    darkTheme: isDarkThemeId(settings?.darkTheme)
      ? settings.darkTheme
      : DEFAULT_DARK_THEME,
    navigationLayout:
      settings?.navigationLayout === "tree" ? "tree" : "note-list",
    issueIdPrefix: normalizeIssueIdPrefix(settings?.issueIdPrefix),
    captureShortcut: normalizeAccelerator(settings?.captureShortcut),
  };
}

/**
 * Normalize persisted tabs without relying on their order for preview state.
 * Legacy string entries are pinned, duplicate paths collapse to one tab, and
 * the first preview wins when malformed data contains several previews.
 */
export function normalizeSessionTabs(
  tabs?: readonly SessionTabInput[] | null,
  availablePaths?: readonly string[],
): SessionTab[] {
  const available = availablePaths ? new Set(availablePaths) : undefined;
  const byPath = new Map<string, SessionTab>();

  for (const rawTab of tabs ?? []) {
    const tab =
      typeof rawTab === "string"
        ? { path: rawTab, preview: false }
        : rawTab && typeof rawTab.path === "string"
          ? {
              path: rawTab.path,
              ...groupFields(rawTab.group),
              preview: rawTab.preview === true,
            }
          : undefined;
    if (!tab || tab.path.length === 0 || available?.has(tab.path) === false) {
      continue;
    }

    const existing = byPath.get(tab.path);
    if (!existing) {
      byPath.set(tab.path, tab);
    } else {
      // A duplicate pinned record must never be downgraded to preview.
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

/**
 * Keep a split only when it has tabs that are not open in another pane. Panes
 * without tabs are dropped; sizes survive only when every pane does.
 */
export function normalizeNotesSplit(
  value: unknown,
  focusedTabs: readonly SessionTab[],
  availablePaths?: readonly string[],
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
      item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const tabs = normalizeSessionTabs(
      Array.isArray(pane.tabs) ? (pane.tabs as SessionTabInput[]) : [],
      availablePaths,
    ).filter((tab) => !seen.has(tab.path));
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

export function normalizeVaultSession(
  session?: UnnormalizedVaultSession | null,
  availablePaths?: readonly string[],
): VaultSession {
  const tabs = normalizeSessionTabs(session?.tabs, availablePaths);
  const activePath =
    typeof session?.activePath === "string" &&
    tabs.some((tab) => tab.path === session.activePath)
      ? session.activePath
      : null;
  const available = availablePaths ? new Set(availablePaths) : undefined;
  const favorites = [...new Set(session?.favorites ?? [])].filter(
    (path) =>
      typeof path === "string" &&
      path.length > 0 &&
      (available ? available.has(path) : true),
  );
  const tasksProject =
    typeof session?.tasksProject === "string" && session.tasksProject.length > 0
      ? session.tasksProject
      : null;
  const tasksDestinations: TasksDestination[] = [
    "all",
    "active",
    "backlog",
    "completed",
    "projects",
    "review",
    "waiting",
    "project",
  ];
  const tasksProjectViews: TasksProjectView[] = ["overview", "issues", "board"];
  const tasksView: TasksView = session?.tasksView === "list" ? "list" : "board";
  const restoredDestination =
    session?.tasksDestination &&
    tasksDestinations.includes(session.tasksDestination)
      ? session.tasksDestination
      : tasksProject
        ? "project"
        : "all";
  const tasksDestination =
    restoredDestination === "active" ||
    restoredDestination === "backlog" ||
    restoredDestination === "completed"
      ? "all"
      : restoredDestination;
  const tasksProjectView =
    session?.tasksProjectView &&
    tasksProjectViews.includes(session.tasksProjectView)
      ? session.tasksProjectView
      : tasksView === "list"
        ? "issues"
        : "board";
  const fallbackTaskTarget: TasksTabTarget =
    tasksDestination === "project" && tasksProject
      ? { kind: "project", project: tasksProject, view: tasksProjectView }
      : {
          kind: "destination",
          destination:
            tasksDestination === "project" ? "all" : tasksDestination,
          view: tasksView,
        };
  const tasksTabs = normalizeTasksSessionTabs(
    session?.tasksTabs,
    fallbackTaskTarget,
  );
  const activeTasksTabId = tasksTabs.some(
    (tab) => tab.id === session?.activeTasksTabId,
  )
    ? (session?.activeTasksTabId ?? null)
    : (tasksTabs[0]?.id ?? null);
  const journalView = normalizeJournalNavigation(session?.journalView);
  const savedSearches = normalizeSavedSearches(session?.savedSearches);

  return {
    tabs,
    activePath,
    notesSplit: normalizeNotesSplit(session?.notesSplit, tabs, availablePaths),
    leftCollapsed: session?.leftCollapsed ?? false,
    rightCollapsed: session?.rightCollapsed ?? false,
    favorites,
    workspaceMode:
      session?.workspaceMode === "tasks" ||
      session?.workspaceMode === "journal" ||
      session?.workspaceMode === "focus" ||
      session?.workspaceMode === "calendar"
        ? session.workspaceMode
        : "notes",
    tasksView,
    tasksProject,
    tasksDestination,
    tasksProjectView,
    tasksTabs,
    activeTasksTabId,
    tasksProjectOrder: normalizeOrderedIds(session?.tasksProjectOrder),
    tasksPinnedProjects: normalizeOrderedIds(session?.tasksPinnedProjects),
    tasksViews: normalizeIssueViews(session?.tasksViews),
    tasksListColumnWidths: normalizeIssueColumnWidths(
      session?.tasksListColumnWidths,
    ),
    journalView,
    savedSearches,
    pinnedSearches: normalizePinnedSearches(
      session?.pinnedSearches,
      savedSearches,
    ),
    folderStyles: normalizeFolderStyles(session?.folderStyles),
    folderTemplates: normalizeFolderTemplates(session?.folderTemplates),
    journalCalendar: session?.journalCalendar === true,
    todaySections: normalizeTodayLayout(session?.todaySections),
    layouts: normalizeLayouts(session?.layouts),
  };
}

export function normalizeJournalTarget(
  value: unknown,
): JournalTarget | undefined {
  if (!value || typeof value !== "object") return undefined;
  const target = value as Record<string, unknown>;
  if (
    target.kind === "view" &&
    JOURNAL_VIEWS.includes(target.view as JournalView)
  ) {
    return { kind: "view", view: target.view as JournalView };
  }
  if (
    target.kind === "tag" &&
    typeof target.tag === "string" &&
    isJournalTagPath(target.tag.toLowerCase())
  ) {
    return { kind: "tag", tag: target.tag.toLowerCase() };
  }
  if (
    target.kind === "day" &&
    typeof target.day === "string" &&
    /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(target.day)
  ) {
    return { kind: "day", day: target.day };
  }
  return undefined;
}

function normalizeJournalHistory(value: unknown): JournalTarget[] {
  return Array.isArray(value)
    ? value
        .map(normalizeJournalTarget)
        .filter((target): target is JournalTarget => Boolean(target))
        .slice(-50)
    : [];
}

export function normalizeJournalNavigation(value: unknown): JournalNavigation {
  const raw =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  return {
    target: normalizeJournalTarget(raw.target) ?? { kind: "view", view: "all" },
    back: normalizeJournalHistory(raw.back),
    forward: normalizeJournalHistory(raw.forward),
  };
}

function normalizeTasksTabTarget(value: unknown): TasksTabTarget | undefined {
  if (!value || typeof value !== "object") return undefined;
  const target = value as Record<string, unknown>;
  if (
    target.kind === "issue" &&
    typeof target.issue === "string" &&
    target.issue.length > 0
  ) {
    return { kind: "issue", issue: target.issue };
  }
  if (
    target.kind === "view" &&
    typeof target.id === "string" &&
    target.id.length > 0
  ) {
    return {
      kind: "view",
      id: target.id,
      view: target.view === "board" ? "board" : "list",
    };
  }
  if (
    target.kind === "project" &&
    typeof target.project === "string" &&
    target.project.length > 0 &&
    (target.view === "overview" ||
      target.view === "issues" ||
      target.view === "board")
  ) {
    return {
      kind: "project",
      project: target.project,
      view: target.view,
    };
  }
  if (
    target.kind === "destination" &&
    (target.destination === "all" ||
      target.destination === "active" ||
      target.destination === "backlog" ||
      target.destination === "completed" ||
      target.destination === "projects" ||
      target.destination === "review" ||
      target.destination === "waiting") &&
    (target.view === "list" || target.view === "board")
  ) {
    return {
      kind: "destination",
      destination:
        target.destination === "active" ||
        target.destination === "backlog" ||
        target.destination === "completed"
          ? "all"
          : target.destination,
      view: target.view,
    };
  }
  return undefined;
}

function normalizeTasksHistory(value: unknown): TasksTabTarget[] {
  return Array.isArray(value)
    ? value
        .map(normalizeTasksTabTarget)
        .filter((target): target is TasksTabTarget => Boolean(target))
        .slice(-50)
    : [];
}

export function normalizeTasksSessionTabs(
  tabs: readonly TasksSessionTabInput[] | null | undefined,
  fallback: TasksTabTarget = {
    kind: "destination",
    destination: "all",
    view: "board",
  },
): TasksSessionTab[] {
  const normalized: TasksSessionTab[] = [];
  const ids = new Set<string>();
  let previewSeen = false;
  for (const raw of tabs ?? []) {
    const target = normalizeTasksTabTarget(raw?.target);
    if (!target || typeof raw?.id !== "string" || !raw.id || ids.has(raw.id)) {
      continue;
    }
    ids.add(raw.id);
    const preview = raw.preview === true && !previewSeen;
    if (preview) previewSeen = true;
    normalized.push({
      id: raw.id,
      target,
      back: normalizeTasksHistory(raw.back),
      forward: normalizeTasksHistory(raw.forward),
      preview,
    });
  }
  return normalized.length
    ? normalized
    : [
        {
          id: "tasks-home",
          target: fallback,
          back: [],
          forward: [],
          preview: false,
        },
      ];
}

export function load(): Promise<CopperSettings> {
  return copperInvoke<Partial<CopperSettings>>("load_settings").then(
    normalizeSettings,
  );
}

export function save(settings: CopperSettings): Promise<void> {
  return copperInvoke<void>("save_settings", {
    settings: normalizeSettings(settings),
  });
}

export function loadSession(vaultId: string): Promise<VaultSession> {
  return copperInvoke<UnnormalizedVaultSession>("load_session", {
    vaultId,
  }).then(normalizeVaultSession);
}

export function saveSession(
  vaultId: string,
  session: VaultSession | UnnormalizedVaultSession,
): Promise<void> {
  return copperInvoke<void>("save_session", {
    vaultId,
    session: normalizeVaultSession(session),
  });
}

/** Asks for a place and saves all settings there. */
export const exportFile = () => copperInvoke<boolean>("export_settings", {});
/** Asks for a file and replaces the settings with it. */
export const importFile = () => copperInvoke<boolean>("import_settings", {});
