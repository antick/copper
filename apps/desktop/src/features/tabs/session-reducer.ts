import {
  MAX_NOTES_PANES,
  normalizeSessionTabs,
  type SessionTab,
  type SessionTabInput,
} from "@/lib/copper/settings";

import {
  mapLayouts,
  normalizeLayouts,
  type TabLayout,
} from "../../../shared/tab-layouts";

export type EditorTab = SessionTab;
export type { SessionTabInput };

/** The most editor panes the Notes editor shows side by side. */
export const MAX_EDITOR_PANES = MAX_NOTES_PANES;

/** The tabs of one editor pane. */
export interface EditorGroup {
  tabs: EditorTab[];
  activePath?: string;
}

/** A closed tab with the place it had. */
export interface ClosedTab {
  path: string;
  index: number;
  pane: number;
  group?: EditorTab["group"];
}
const MAX_CLOSED = 30;

/** The unfocused panes of a split editor and where the focused pane sits. */
export interface SplitLayout {
  /** Unfocused panes in screen order. */
  panes: EditorGroup[];
  /** Screen position of the focused pane among all panes. */
  focusedIndex: number;
  /** Share of the editor width per pane in screen order; equal when absent. */
  sizes?: number[];
  /** Stable pane ids in screen order, so panes keep their editors when others move. */
  ids?: number[];
}

/**
 * `tabs` and `activePath` always describe the focused editor pane. When the
 * editor is split, `split` holds the other panes in screen order.
 */
export interface SessionState {
  tabs: EditorTab[];
  activePath?: string;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  favorites: string[];
  split?: SplitLayout;
  /** Tabs that were closed, the last one at the end. */
  closed?: ClosedTab[];
  /** Named sets of tabs. */
  layouts?: TabLayout[];
  /** Id of the only pane when the editor is not split; 0 when absent. */
  paneId?: number;
}

export interface RestorableGroup {
  tabs?: readonly SessionTabInput[] | null;
  activePath?: string | null;
}

export interface RestorableSplit {
  panes?: readonly RestorableGroup[] | null;
  focusedIndex?: number | null;
  sizes?: readonly number[] | null;
}

export interface RestorableSession {
  tabs?: readonly SessionTabInput[] | null;
  activePath?: string | null;
  leftCollapsed?: boolean;
  rightCollapsed?: boolean;
  favorites?: readonly string[] | null;
  split?: RestorableSplit | null;
  layouts?: TabLayout[];
}

export type SessionAction =
  | {
      type: "group-tab";
      path: string;
      group?: EditorTab["group"];
      toggle?: boolean;
    }
  /** Keeps the open tabs under a name, in place of an earlier set. */
  | { type: "save-layout"; name: string }
  | { type: "remove-layout"; name: string }
  /** Shows a named set. Files that are gone stay closed. */
  | { type: "open-layout"; name: string; exists: (path: string) => boolean }
  | { type: "open"; path: string }
  | { type: "open-preview"; path: string }
  | { type: "open-pinned"; path: string }
  | { type: "pin"; path: string }
  | { type: "activate"; path: string }
  | { type: "close"; path: string }
  /** Closes tabs of the same pane, all others or those to the right. */
  | { type: "close-many"; path: string; which: "others" | "right" }
  /** Opens a closed tab again and forgets the ones closed after it. */
  | { type: "reopen"; path: string }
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
  /** Focus the pane at a screen position, or the next pane when omitted. */
  | { type: "focus-pane"; index?: number }
  /** Show a file in a pane beside this one, opening it when needed. */
  | { type: "open-to-side"; path?: string }
  /**
   * Move a tab into the pane at a screen position, before `index` in its tab
   * list, or into a new pane placed `before` or `after` that pane.
   */
  | {
      type: "move-tab";
      path: string;
      pane: number;
      index?: number;
      newPane?: "before" | "after";
    }
  /** Close the pane at a screen position, or the focused pane, keeping its tabs. */
  | { type: "close-pane"; index?: number }
  | { type: "close-split" }
  | { type: "resize-panes"; sizes: readonly number[] };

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

/** Keep each named group at its first occurrence, even after merging panes. */
function tabBlocks(tabs: EditorTab[]) {
  const blocks: EditorTab[][] = [];
  const groups = new Map<string, EditorTab[]>();
  for (const tab of tabs) {
    const group = tab.group;
    if (!group) {
      blocks.push([tab]);
      continue;
    }
    const members = groups.get(group.name);
    if (members) {
      // A group may have been collapsed or recolored in just one pane.
      members.push({ ...tab, group: members[0].group, preview: false });
    } else {
      const block = [{ ...tab, preview: false }];
      groups.set(group.name, block);
      blocks.push(block);
    }
  }
  return blocks;
}

function contiguousTabs(tabs: EditorTab[]) {
  return tabs.some((tab) => tab.group) ? tabBlocks(tabs).flat() : tabs;
}

/** Cross group boundaries as a unit, but allow members to swap within a group. */
function reorderTabs(tabs: EditorTab[], from: number, to: number) {
  if (!tabs[from] || !tabs[to] || from === to) return tabs;
  if (tabs[from].group?.name === tabs[to].group?.name) {
    const next = [...tabs];
    next.splice(from, 1);
    next.splice(to, 0, tabs[from]);
    return next;
  }
  const blocks = tabBlocks(tabs);
  const source = blocks.findIndex((block) =>
    block.some((tab) => tab.path === tabs[from].path),
  );
  const target = blocks.findIndex((block) =>
    block.some((tab) => tab.path === tabs[to].path),
  );
  const [moved] = blocks.splice(source, 1);
  blocks.splice(target, 0, moved);
  return blocks.flat();
}

/** All panes in screen order, including the focused one. */
interface Layout {
  panes: EditorGroup[];
  focus: number;
  sizes?: number[];
  ids: number[];
}

function clampIndex(value: number | null | undefined, max: number) {
  return Number.isInteger(value)
    ? Math.min(max, Math.max(0, value as number))
    : 0;
}

/** Pane sizes that match the pane count, as positive shares that sum to 1. */
function validSizes(
  sizes: readonly number[] | null | undefined,
  count: number,
) {
  if (!sizes || sizes.length !== count || count < 2) return undefined;
  if (!sizes.every((size) => Number.isFinite(size) && size > 0))
    return undefined;
  const total = sizes.reduce((sum, size) => sum + size, 0);
  return sizes.map((size) => size / total);
}

function layoutOf(state: SessionState): Layout {
  const focused = { tabs: state.tabs, activePath: state.activePath };
  if (!state.split)
    return { panes: [focused], focus: 0, ids: [state.paneId ?? 0] };
  const others = state.split.panes;
  const focus = clampIndex(state.split.focusedIndex, others.length);
  const panes = [...others.slice(0, focus), focused, ...others.slice(focus)];
  const ids =
    state.split.ids?.length === panes.length &&
    new Set(state.split.ids).size === panes.length
      ? state.split.ids
      : panes.map((_, index) => index);
  return {
    panes,
    focus,
    sizes: validSizes(state.split.sizes, panes.length),
    ids,
  };
}

/** All editor panes in screen order with their stable ids. */
export function editorPanes(state: SessionState) {
  const layout = layoutOf(state);
  return layout.panes.map((pane, index) => ({
    ...pane,
    id: layout.ids[index],
    focused: index === layout.focus,
  }));
}

function nextPaneId(ids: readonly number[]) {
  return ids.length ? Math.max(...ids) + 1 : 0;
}

/** A state without a split, keeping the remaining pane's id so its editor survives. */
function singlePane(state: SessionState, id: number): SessionState {
  const { split: _split, paneId: _paneId, ...rest } = state;
  return id ? { ...rest, paneId: id } : rest;
}

/**
 * Store a layout: a path is open in one pane only, the focused pane wins
 * duplicates, empty panes close and give their size to a neighbour, and a
 * single pane is no split at all.
 */
function withLayout(state: SessionState, layout: Layout): SessionState {
  const seen = new Set<string>();
  const dedupe = (pane: EditorGroup) => {
    const tabs = normalizeSessionTabs(pane.tabs).filter(
      (tab) => !seen.has(tab.path),
    );
    for (const tab of tabs) seen.add(tab.path);
    return { ...pane, tabs };
  };
  const focusedPane = dedupe(layout.panes[layout.focus] ?? { tabs: [] });
  let panes = layout.panes.map((pane, index) =>
    index === layout.focus ? focusedPane : dedupe(pane),
  );
  let focus = layout.focus;
  // A pane that gets focus because the focused pane closed shows its first tab.
  let focusLost = false;
  let ids = [...layout.ids];
  let sizes = validSizes(layout.sizes, panes.length);

  // More panes than the editor shows: fold the extra ones into the last pane.
  while (panes.length > MAX_EDITOR_PANES) {
    const last = panes.length - 1;
    panes[last - 1] = {
      ...panes[last - 1],
      tabs: [...panes[last - 1].tabs, ...panes[last].tabs],
    };
    if (focus === last) focus = last - 1;
    panes = panes.slice(0, last);
    ids = ids.slice(0, last);
    sizes = undefined;
  }

  for (let index = panes.length - 1; index >= 0 && panes.length > 1; index--) {
    if (panes[index].tabs.length > 0) continue;
    const neighbour = index > 0 ? index - 1 : 0;
    if (sizes) {
      const next = [...sizes];
      next[index > 0 ? index - 1 : index + 1] += next[index];
      next.splice(index, 1);
      sizes = next;
    }
    panes = panes.filter((_, at) => at !== index);
    ids = ids.filter((_, at) => at !== index);
    if (focus === index) {
      focus = neighbour;
      focusLost = true;
    } else if (focus > index) focus -= 1;
  }

  panes = panes.map((pane, index) => ({
    tabs: contiguousTabs(pane.tabs),
    activePath: pathIsOpen(pane.tabs, pane.activePath)
      ? pane.activePath
      : index === focus && !focusLost
        ? undefined
        : pane.tabs[0]?.path,
  }));
  const focusedResult = panes[focus];
  const base: SessionState = {
    ...singlePane(state, 0),
    tabs: focusedResult.tabs,
    activePath: focusedResult.activePath,
  };
  if (panes.length < 2) return singlePane(base, ids[focus] ?? 0);
  const finalSizes = validSizes(sizes, panes.length);
  return {
    ...base,
    split: {
      panes: panes.filter((_, index) => index !== focus),
      focusedIndex: focus,
      ...(finalSizes ? { sizes: finalSizes } : {}),
      ids,
    },
  };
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
  const base: SessionState = {
    tabs,
    activePath,
    leftCollapsed: session?.leftCollapsed ?? false,
    rightCollapsed: session?.rightCollapsed ?? false,
    favorites,
  };
  const split = session?.split;
  const others = Array.isArray(split?.panes) ? split.panes : [];
  if (!split || typeof split !== "object" || others.length === 0) {
    return { ...base, tabs: contiguousTabs(tabs) };
  }
  const restored: EditorGroup[] = others
    .filter((pane) => pane && typeof pane === "object")
    .map((pane) => ({
      tabs: normalizeSessionTabs(pane.tabs, availablePaths),
      activePath: pane.activePath ?? undefined,
    }));
  const focus = clampIndex(split.focusedIndex, restored.length);
  const panes = [
    ...restored.slice(0, focus),
    { tabs, activePath },
    ...restored.slice(focus),
  ];
  return withLayout(base, {
    panes,
    focus,
    sizes: validSizes(split.sizes, panes.length),
    ids: panes.map((_, index) => index),
  });
}

/** Explicit alias for callers restoring data after the vault tree is loaded. */
export const normalizeRestoredSession = normalizeSession;

function normalizeState(state: SessionState): SessionState {
  const layout = layoutOf(state);
  // Keep the focused pane's active path as is: no active tab is a valid state.
  const panes = layout.panes.map((pane) => ({
    ...pane,
    tabs: normalizeSessionTabs(pane.tabs),
  }));
  const normalized = withLayout(
    { ...state, favorites: normalizeFavorites(state.favorites) },
    { ...layout, panes },
  );
  return normalized;
}

function focusPane(state: SessionState, index: number): SessionState {
  const layout = layoutOf(state);
  if (index === layout.focus || index < 0 || index >= layout.panes.length)
    return state;
  return withLayout(state, { ...layout, focus: index });
}

/** Open actions focus the pane that already shows the path. */
function focusPaneWith(state: SessionState, path: string): SessionState {
  if (!state.split || pathIsOpen(state.tabs, path)) return state;
  const layout = layoutOf(state);
  const index = layout.panes.findIndex((pane) => pathIsOpen(pane.tabs, path));
  return index >= 0 ? focusPane(state, index) : state;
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

/** Remove matching paths from every pane and close emptied panes. */
function removePaths(
  state: SessionState,
  removed: (path: string) => boolean,
): SessionState {
  const layout = layoutOf(state);
  return withLayout(state, {
    ...layout,
    panes: layout.panes.map((pane) =>
      removeFromList(pane.tabs, pane.activePath, removed),
    ),
  });
}

/** Closes tabs and keeps their places, so they can be opened again. */
function closeTabs(
  state: SessionState,
  closing: (path: string) => boolean,
): SessionState {
  const layout = layoutOf(state);
  const closed = layout.panes.flatMap((pane, at) =>
    pane.tabs.flatMap(({ path, group }, index): ClosedTab[] =>
      closing(path)
        ? [
            {
              path,
              index,
              pane: layout.ids[at],
              ...(group ? { group } : {}),
            },
          ]
        : [],
    ),
  );
  if (!closed.length) return state;
  // Opened again one by one from the end, each finds its place.
  return {
    ...removePaths(state, closing),
    closed: [...(state.closed ?? []), ...closed.reverse()].slice(-MAX_CLOSED),
  };
}

function reopenTab(state: SessionState, path: string): SessionState {
  const closed = state.closed ?? [];
  const at = closed.map((tab) => tab.path).lastIndexOf(path);
  if (at < 0) return state;
  const tab = closed[at];
  const kept = { ...state, closed: closed.slice(0, at) };
  const open = focusPaneWith(kept, path);
  if (pathIsOpen(open.tabs, path)) return { ...open, activePath: path };
  const layout = layoutOf(kept);
  const pane = Math.max(0, layout.ids.indexOf(tab.pane));
  const target = layout.ids.includes(tab.pane) ? pane : layout.focus;
  return withLayout(kept, {
    ...layout,
    panes: layout.panes.map((group, index) =>
      index === target
        ? insertTab(
            group,
            {
              path,
              preview: false,
              ...(tab.group ? { group: tab.group } : {}),
            },
            tab.index,
          )
        : group,
    ),
    focus: target,
  });
}

function insertTab(
  pane: EditorGroup,
  tab: EditorTab,
  index = pane.tabs.length,
): EditorGroup {
  const tabs = pane.tabs.filter((item) => item.path !== tab.path);
  const at = Math.min(Math.max(0, index), tabs.length);
  tabs.splice(at, 0, { ...tab, preview: false });
  return { tabs, activePath: tab.path };
}

/**
 * Move `path` from its pane into the pane at `target`, or into a new pane
 * inserted at screen position `target` when `create` is set. The receiving
 * pane gets focus.
 */
function moveTab(
  state: SessionState,
  path: string,
  target: number,
  options: { index?: number; create?: boolean; beside?: number } = {},
): SessionState {
  const layout = layoutOf(state);
  const source = layout.panes.findIndex((pane) => pathIsOpen(pane.tabs, path));
  if (source < 0) return state;
  const tab = layout.panes[source].tabs.find(
    (item) => item.path === path,
  ) as EditorTab;
  const count = layout.panes.length;
  if (options.create) {
    if (count >= MAX_EDITOR_PANES) return state;
    // Moving a pane's only tab into a new pane beside it changes nothing.
    if (
      layout.panes[source].tabs.length === 1 &&
      (target === source || target === source + 1)
    )
      return state;
    const at = Math.min(Math.max(0, target), count);
    const panes = layout.panes.map((pane, index) =>
      index === source
        ? removeFromList(pane.tabs, pane.activePath, (item) => item === path)
        : pane,
    );
    panes.splice(at, 0, {
      tabs: [{ ...tab, preview: false }],
      activePath: path,
    });
    let sizes = layout.sizes;
    if (sizes) {
      // The new pane takes half of the pane it was split from.
      const from = Math.min(options.beside ?? at, count - 1);
      const next = [...sizes];
      const half = next[from] / 2;
      next[from] = half;
      next.splice(at, 0, half);
      sizes = next;
    }
    const ids = [...layout.ids];
    ids.splice(at, 0, nextPaneId(layout.ids));
    return withLayout(state, { panes, focus: at, sizes, ids });
  }
  if (target < 0 || target >= count) return state;
  if (target === source) {
    // A tab dropped on its own pane's editor, with no tab position, stays put.
    if (options.index === undefined) return state;
    const pane = layout.panes[source];
    const from = pane.tabs.findIndex((item) => item.path === path);
    let to = options.index;
    if (to > from) to -= 1;
    const tabs = reorderTabs(
      pane.tabs,
      from,
      clampIndex(to, pane.tabs.length - 1),
    );
    const panes = [...layout.panes];
    panes[source] = { tabs, activePath: path };
    return withLayout(state, { ...layout, panes, focus: source });
  }
  const panes = layout.panes.map((pane, index) =>
    index === source
      ? removeFromList(pane.tabs, pane.activePath, (item) => item === path)
      : index === target
        ? insertTab(pane, tab, options.index)
        : pane,
  );
  return withLayout(state, { ...layout, panes, focus: target });
}

/**
 * Open the focused pane's note to the side: in a new pane on its right, or in
 * the neighbouring pane when the editor already shows every pane it can or
 * the note is the pane's only tab.
 */
function openToSide(
  state: SessionState,
  path: string | undefined,
): SessionState {
  if (!path) return state;
  if (!pathIsOpen(state.tabs, path)) {
    // Already beside this pane, or not open anywhere yet.
    const other = focusPaneWith(state, path);
    return pathIsOpen(other.tabs, path)
      ? { ...other, activePath: path }
      : openToSide(openPinned(state, path), path);
  }
  const layout = layoutOf(state);
  const count = layout.panes.length;
  const neighbour =
    layout.focus + 1 < count ? layout.focus + 1 : layout.focus - 1;
  if (state.tabs.length === 1) {
    return count > 1 ? moveTab(state, path, neighbour) : state;
  }
  if (count < MAX_EDITOR_PANES)
    return moveTab(state, path, layout.focus + 1, {
      create: true,
      beside: layout.focus,
    });
  return moveTab(state, path, neighbour);
}

/** Close a pane and move its tabs to the pane on its left, or right for the first. */
function closePane(state: SessionState, index: number): SessionState {
  const layout = layoutOf(state);
  const count = layout.panes.length;
  if (count < 2 || index < 0 || index >= count) return state;
  const target = index > 0 ? index - 1 : 1;
  const closing = layout.panes[index];
  const panes = layout.panes.map((pane, at) => {
    if (at === index) return { tabs: [] };
    if (at !== target) return pane;
    const open = new Set(pane.tabs.map((tab) => tab.path));
    return {
      tabs: [
        ...pane.tabs,
        ...closing.tabs.filter((tab) => !open.has(tab.path)),
      ],
      activePath:
        index === layout.focus
          ? (closing.activePath ?? pane.activePath)
          : pane.activePath,
    };
  });
  const focus = layout.focus === index ? target : layout.focus;
  return withLayout(state, { ...layout, panes, focus });
}

/** Merge every pane into the focused one: its tabs first, then the others in screen order. */
function closeSplit(state: SessionState): SessionState {
  if (!state.split) return state;
  const others = state.split.panes.flatMap((pane) => pane.tabs);
  const layout = layoutOf(state);
  return {
    ...singlePane(state, layout.ids[layout.focus] ?? 0),
    tabs: contiguousTabs(normalizeSessionTabs([...state.tabs, ...others])),
  };
}

function resizePanes(
  state: SessionState,
  sizes: readonly number[],
): SessionState {
  const layout = layoutOf(state);
  const valid = validSizes(sizes, layout.panes.length);
  return valid ? withLayout(state, { ...layout, sizes: valid }) : state;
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
      return closeTabs(current, (path) => path === action.path);
    case "close-many": {
      const pane = layoutOf(current).panes.find(({ tabs }) =>
        pathIsOpen(tabs, action.path),
      );
      if (!pane) return current;
      const at = pane.tabs.findIndex((tab) => tab.path === action.path);
      const closing = new Set(
        pane.tabs
          .filter((_, index) =>
            action.which === "right" ? index > at : index !== at,
          )
          .map((tab) => tab.path),
      );
      return closeTabs(current, (path) => closing.has(path));
    }
    case "reopen":
      return reopenTab(current, action.path);
    case "group-tab": {
      const tab = current.tabs.find((t) => t.path === action.path);
      if (!tab) return current;
      const group = action.group;
      const tabs = current.tabs.map((t) =>
        group && t.group?.name === group.name ? { ...t, group } : t,
      );
      if (!action.toggle) {
        tabs.splice(current.tabs.indexOf(tab), 1);
        const last = group
          ? tabs.map((t) => t.group?.name).lastIndexOf(group.name)
          : -1;
        tabs.splice(last < 0 ? tabs.length : last + 1, 0, {
          path: tab.path,
          preview: false,
          ...(group ? { group } : {}),
        });
      }
      return { ...current, tabs };
    }
    case "reorder":
      return {
        ...current,
        tabs: reorderTabs(current.tabs, action.from, action.to),
      };
    case "restore":
      return {
        ...normalizeSession(
          action.session,
          action.availablePaths ?? action.validPaths,
        ),
        layouts: normalizeLayouts(action.session.layouts ?? current.layouts),
      };
    case "save-layout": {
      const { panes, focus } = layoutOf(current);
      return {
        ...current,
        layouts: normalizeLayouts([
          {
            name: action.name,
            focus,
            panes: panes.map(({ tabs, activePath }) => ({
              paths: tabs.map(({ path }) => path),
              active: activePath,
            })),
          },
          ...(current.layouts ?? []).filter(({ name }) => name !== action.name),
        ]),
      };
    }
    case "remove-layout":
      return {
        ...current,
        layouts: current.layouts?.filter(({ name }) => name !== action.name),
      };
    case "open-layout": {
      const [found] = mapLayouts(
        (current.layouts ?? []).filter(({ name }) => name === action.name),
        (path) => (action.exists(path) ? path : null),
      );
      if (!found) return current;
      return withLayout(current, {
        focus: found.focus,
        ids: found.panes.map((_, index) => index),
        panes: found.panes.map(({ paths, active }) => ({
          tabs: paths.map((path) => ({ path, preview: false })),
          activePath: active ?? paths[0],
        })),
      });
    }
    case "rename": {
      if (!action.from || !action.to || action.from === action.to) {
        return current;
      }
      const renamePath = (path: string) =>
        path === action.from || path.startsWith(`${action.from}/`)
          ? `${action.to}${path.slice(action.from.length)}`
          : path;
      const layout = layoutOf(current);
      return withLayout(
        {
          ...current,
          favorites: current.favorites.map(renamePath),
          ...(current.layouts
            ? { layouts: mapLayouts(current.layouts, renamePath) }
            : {}),
          ...(current.closed
            ? {
                closed: current.closed.map((tab) => ({
                  ...tab,
                  path: renamePath(tab.path),
                })),
              }
            : {}),
        },
        {
          ...layout,
          panes: layout.panes.map((pane) => ({
            tabs: pane.tabs.map((tab) => ({
              ...tab,
              path: renamePath(tab.path),
            })),
            activePath: pane.activePath
              ? renamePath(pane.activePath)
              : pane.activePath,
          })),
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
          ...(current.closed
            ? { closed: current.closed.filter(({ path }) => !removed(path)) }
            : {}),
        },
        removed,
      );
    }
    case "focus-pane": {
      const layout = layoutOf(current);
      return focusPane(
        current,
        action.index ?? (layout.focus + 1) % layout.panes.length,
      );
    }
    case "open-to-side":
      return openToSide(current, action.path ?? current.activePath);
    case "move-tab": {
      if (!action.newPane) {
        return moveTab(current, action.path, action.pane, {
          index: action.index,
        });
      }
      return moveTab(
        current,
        action.path,
        action.newPane === "after" ? action.pane + 1 : action.pane,
        { create: true, beside: action.pane },
      );
    }
    case "close-pane":
      return closePane(current, action.index ?? layoutOf(current).focus);
    case "close-split":
      return closeSplit(current);
    case "resize-panes":
      return resizePanes(current, action.sizes);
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
