import {
  normalizeSessionTabs,
  type SessionTab,
  type SessionTabInput,
} from "@/lib/copper/settings";

export type EditorTab = SessionTab;
export type { SessionTabInput };

export type SplitSide = "left" | "right";

/** The unfocused editor pane of a split, drawn on `side`. */
export interface SplitPane {
  tabs: EditorTab[];
  activePath?: string;
  side: SplitSide;
}

/**
 * `tabs` and `activePath` always describe the focused editor pane. When the
 * editor is split, `split` holds the other pane; focusing it swaps the two.
 */
export interface SessionState {
  tabs: EditorTab[];
  activePath?: string;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  favorites: string[];
  split?: SplitPane;
}

export interface RestorableSplit {
  tabs?: readonly SessionTabInput[] | null;
  activePath?: string | null;
  side?: string | null;
}

export interface RestorableSession {
  tabs?: readonly SessionTabInput[] | null;
  activePath?: string | null;
  leftCollapsed?: boolean;
  rightCollapsed?: boolean;
  favorites?: readonly string[] | null;
  split?: RestorableSplit | null;
}

export type SessionAction =
  | { type: "open"; path: string }
  | { type: "open-preview"; path: string }
  | { type: "open-pinned"; path: string }
  | { type: "pin"; path: string }
  | { type: "activate"; path: string }
  | { type: "close"; path: string }
  | { type: "reorder"; from: number; to: number }
  | {
      type: "restore";
      session: RestorableSession;
      availablePaths?: readonly string[];
      validPaths?: readonly string[];
    }
  | { type: "rename"; from: string; to: string }
  | { type: "remove"; path: string }
  | { type: "toggle-left" }
  | { type: "toggle-right" }
  | { type: "set-left"; value: boolean }
  | { type: "set-right"; value: boolean }
  | { type: "toggle-favorite"; path: string }
  | { type: "focus-pane" }
  | { type: "open-to-side"; path?: string }
  | { type: "close-split" };

export const emptySession: SessionState = {
  tabs: [],
  activePath: undefined,
  leftCollapsed: false,
  rightCollapsed: false,
  favorites: [],
};

function normalizeFavorites(paths: readonly string[] | null | undefined) {
  return [
    ...new Set(
      (paths ?? []).filter(
        (path): path is string => typeof path === "string" && path.length > 0,
      ),
    ),
  ];
}

function pathIsOpen(tabs: readonly EditorTab[], path: string | undefined) {
  return path != null && tabs.some((tab) => tab.path === path);
}

/**
 * Normalize the unfocused pane: a path is open in one pane only, the active
 * path must be open, and a pane without tabs is no split at all.
 */
function normalizeSplit(
  split: RestorableSplit | null | undefined,
  focusedTabs: readonly EditorTab[],
  availablePaths?: readonly string[],
): SplitPane | undefined {
  if (!split || typeof split !== "object") return undefined;
  const focused = new Set(focusedTabs.map((tab) => tab.path));
  const tabs = normalizeSessionTabs(split.tabs, availablePaths).filter(
    (tab) => !focused.has(tab.path),
  );
  if (tabs.length === 0) return undefined;
  const activePath = pathIsOpen(tabs, split.activePath ?? undefined)
    ? (split.activePath ?? undefined)
    : tabs[0].path;
  return { tabs, activePath, side: split.side === "left" ? "left" : "right" };
}

/** Normalize a restored session and optionally discard paths absent from a vault tree. */
export function normalizeSession(
  session?: RestorableSession | null,
  availablePaths?: readonly string[],
): SessionState {
  const tabs = normalizeSessionTabs(session?.tabs, availablePaths);
  const activePath = pathIsOpen(tabs, session?.activePath ?? undefined)
    ? (session?.activePath ?? undefined)
    : undefined;
  const available = availablePaths ? new Set(availablePaths) : undefined;
  const favorites = normalizeFavorites(session?.favorites).filter((path) =>
    available ? available.has(path) : true,
  );
  const split = normalizeSplit(session?.split, tabs, availablePaths);

  return collapseEmptyFocus({
    tabs,
    activePath,
    leftCollapsed: session?.leftCollapsed ?? false,
    rightCollapsed: session?.rightCollapsed ?? false,
    favorites,
    ...(split ? { split } : {}),
  });
}

/** Explicit alias for callers restoring data after the vault tree is loaded. */
export const normalizeRestoredSession = normalizeSession;

function withSplit(
  state: SessionState,
  split: SplitPane | undefined,
): SessionState {
  const { split: _previous, ...rest } = state;
  return split ? { ...rest, split } : rest;
}

/** When the focused pane has no tabs left, the other pane takes over alone. */
function collapseEmptyFocus(state: SessionState): SessionState {
  if (state.tabs.length > 0 || !state.split) return state;
  return withSplit(
    {
      ...state,
      tabs: state.split.tabs,
      activePath: state.split.activePath,
    },
    undefined,
  );
}

function normalizeState(state: SessionState): SessionState {
  const tabs = normalizeSessionTabs(state.tabs);
  return collapseEmptyFocus(
    withSplit(
      {
        ...state,
        tabs,
        activePath: pathIsOpen(tabs, state.activePath)
          ? state.activePath
          : undefined,
        favorites: normalizeFavorites(state.favorites),
      },
      normalizeSplit(state.split, tabs),
    ),
  );
}

/** Focus the other pane by swapping it with the focused one. */
function focusOtherPane(state: SessionState): SessionState {
  if (!state.split) return state;
  return {
    ...state,
    tabs: state.split.tabs,
    activePath: state.split.activePath,
    split: {
      tabs: state.tabs,
      activePath: state.activePath,
      side: state.split.side === "left" ? "right" : "left",
    },
  };
}

/** Open actions focus the other pane first when it already shows the path. */
function focusPaneWith(state: SessionState, path: string): SessionState {
  return !pathIsOpen(state.tabs, path) &&
    pathIsOpen(state.split?.tabs ?? [], path)
    ? focusOtherPane(state)
    : state;
}

function removeFromList(
  tabs: readonly EditorTab[],
  activePath: string | undefined,
  removed: (path: string) => boolean,
) {
  const firstRemovedIndex = tabs.findIndex((tab) => removed(tab.path));
  const next = tabs.filter((tab) => !removed(tab.path));
  return {
    tabs: next,
    activePath:
      activePath && removed(activePath)
        ? fallbackAfterRemoval(next, firstRemovedIndex)
        : activePath,
  };
}

/** Remove matching paths from both panes and collapse an emptied pane. */
function removePaths(
  state: SessionState,
  removed: (path: string) => boolean,
): SessionState {
  const focused = removeFromList(state.tabs, state.activePath, removed);
  const other = state.split
    ? removeFromList(state.split.tabs, state.split.activePath, removed)
    : undefined;
  return collapseEmptyFocus(
    withSplit(
      { ...state, ...focused },
      other && other.tabs.length > 0
        ? { ...other, side: state.split?.side ?? "right" }
        : undefined,
    ),
  );
}

function openToSide(
  state: SessionState,
  path: string | undefined,
): SessionState {
  if (!path || !pathIsOpen(state.tabs, path)) return state;
  const moved = state.tabs.find((tab) => tab.path === path) as EditorTab;
  const remaining = removeFromList(
    state.tabs,
    state.activePath,
    (item) => item === path,
  );
  if (!state.split) {
    // A single tab cannot leave its pane empty; there is nothing to split.
    if (remaining.tabs.length === 0) return state;
    return {
      ...state,
      tabs: [{ ...moved, preview: false }],
      activePath: path,
      split: { ...remaining, side: "left" },
    };
  }
  const target = {
    tabs: [...state.split.tabs, { ...moved, preview: false }],
    activePath: path,
  };
  if (remaining.tabs.length === 0) {
    return withSplit({ ...state, ...target }, undefined);
  }
  return {
    ...state,
    ...target,
    split: {
      ...remaining,
      side: state.split.side === "left" ? "right" : "left",
    },
  };
}

function closeSplit(state: SessionState): SessionState {
  if (!state.split) return state;
  const open = new Set(state.tabs.map((tab) => tab.path));
  return withSplit(
    {
      ...state,
      tabs: normalizeSessionTabs([
        ...state.tabs,
        ...state.split.tabs.filter((tab) => !open.has(tab.path)),
      ]),
    },
    undefined,
  );
}

function openPinned(state: SessionState, path: string): SessionState {
  if (!path) return state;
  const index = state.tabs.findIndex((tab) => tab.path === path);
  if (index >= 0) {
    if (!state.tabs[index].preview) {
      return { ...state, activePath: path };
    }
    const tabs = [...state.tabs];
    tabs[index] = { ...tabs[index], preview: false };
    return { ...state, tabs, activePath: path };
  }
  return {
    ...state,
    tabs: [...state.tabs, { path, preview: false }],
    activePath: path,
  };
}

function openPreview(state: SessionState, path: string): SessionState {
  if (!path) return state;
  const existingIndex = state.tabs.findIndex((tab) => tab.path === path);
  if (existingIndex >= 0) {
    // A single click on an existing pinned tab only activates it.
    return { ...state, activePath: path };
  }

  const previewIndex = state.tabs.findIndex((tab) => tab.preview);
  const tabs = [...state.tabs];
  if (previewIndex >= 0) {
    tabs[previewIndex] = { path, preview: true };
  } else {
    tabs.push({ path, preview: true });
  }
  return { ...state, tabs, activePath: path };
}

function fallbackAfterRemoval(
  tabs: readonly EditorTab[],
  removedIndex: number,
): string | undefined {
  return tabs[removedIndex]?.path ?? tabs[removedIndex - 1]?.path;
}

export function sessionReducer(
  state: SessionState,
  action: SessionAction,
): SessionState {
  const normalized = normalizeState(state);
  const current =
    action.type === "open" ||
    action.type === "open-preview" ||
    action.type === "open-pinned" ||
    action.type === "pin" ||
    action.type === "activate"
      ? focusPaneWith(normalized, action.path)
      : normalized;

  switch (action.type) {
    case "open":
      // Keep the old action as a pinned-open compatibility path. New callers
      // should choose open-preview or open-pinned explicitly.
      return openPinned(current, action.path);
    case "open-preview":
      return openPreview(current, action.path);
    case "open-pinned":
      return openPinned(current, action.path);
    case "pin": {
      const index = current.tabs.findIndex((tab) => tab.path === action.path);
      if (index < 0) return current;
      if (!current.tabs[index].preview) {
        return { ...current, activePath: action.path };
      }
      const tabs = [...current.tabs];
      tabs[index] = { ...tabs[index], preview: false };
      return { ...current, tabs, activePath: action.path };
    }
    case "activate":
      return pathIsOpen(current.tabs, action.path)
        ? { ...current, activePath: action.path }
        : current;
    case "close":
      return removePaths(current, (path) => path === action.path);
    case "reorder": {
      if (
        action.from < 0 ||
        action.from >= current.tabs.length ||
        action.to < 0 ||
        action.to >= current.tabs.length
      ) {
        return current;
      }
      const tabs = [...current.tabs];
      const [moved] = tabs.splice(action.from, 1);
      if (!moved) return current;
      tabs.splice(action.to, 0, moved);
      return { ...current, tabs };
    }
    case "restore":
      return normalizeSession(
        action.session,
        action.availablePaths ?? action.validPaths,
      );
    case "rename": {
      if (!action.from || !action.to || action.from === action.to) {
        return current;
      }
      const renamePath = (path: string) =>
        path === action.from || path.startsWith(`${action.from}/`)
          ? `${action.to}${path.slice(action.from.length)}`
          : path;
      const renameList = (tabs: readonly EditorTab[]) =>
        tabs.map((tab) => ({ ...tab, path: renamePath(tab.path) }));
      return withSplit(
        {
          ...current,
          tabs: renameList(current.tabs),
          activePath: current.activePath
            ? renamePath(current.activePath)
            : current.activePath,
          favorites: current.favorites.map(renamePath),
        },
        current.split && {
          ...current.split,
          tabs: renameList(current.split.tabs),
          activePath: current.split.activePath
            ? renamePath(current.split.activePath)
            : current.split.activePath,
        },
      );
    }
    case "remove": {
      const removed = (path: string) =>
        path === action.path || path.startsWith(`${action.path}/`);
      return removePaths(
        {
          ...current,
          favorites: current.favorites.filter((path) => !removed(path)),
        },
        removed,
      );
    }
    case "focus-pane":
      return focusOtherPane(current);
    case "open-to-side":
      return openToSide(current, action.path ?? current.activePath);
    case "close-split":
      return closeSplit(current);
    case "toggle-left":
      return { ...current, leftCollapsed: !current.leftCollapsed };
    case "toggle-right":
      return { ...current, rightCollapsed: !current.rightCollapsed };
    case "set-left":
      return { ...current, leftCollapsed: action.value };
    case "set-right":
      return { ...current, rightCollapsed: action.value };
    case "toggle-favorite": {
      const favorites = current.favorites.includes(action.path)
        ? current.favorites.filter((path) => path !== action.path)
        : [...current.favorites, action.path];
      return { ...current, favorites };
    }
    default:
      return current;
  }
}

export function cycleTab(state: SessionState, delta: number) {
  const current = normalizeState(state);
  if (current.tabs.length === 0) {
    return current.activePath;
  }
  const index = current.tabs.findIndex(
    (tab) => tab.path === current.activePath,
  );
  const next = (index + delta + current.tabs.length) % current.tabs.length;
  return current.tabs[next]?.path;
}
