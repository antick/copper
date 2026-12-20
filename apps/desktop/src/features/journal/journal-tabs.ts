import {
  JOURNAL_HOME_TAB_ID,
  type JournalSessionTab,
  type JournalSessionTabInput,
  type JournalTabTarget,
  normalizeJournalSessionTabs,
} from "@/lib/copper/settings";

const CLOSED_TAB_LIMIT = 10;
const HISTORY_LIMIT = 50;

export interface JournalTabsState {
  tabs: JournalSessionTab[];
  activeTabId: string;
  closed: Array<{ tab: JournalSessionTab; index: number }>;
}

export type JournalTabsAction =
  | {
      type: "restore";
      tabs?: readonly JournalSessionTabInput[] | null;
      activeTabId?: string | null;
    }
  | { type: "navigate"; target: JournalTabTarget }
  | { type: "open-pinned"; id: string; target: JournalTabTarget }
  | { type: "open-preview"; id: string; target: JournalTabTarget }
  | { type: "activate"; id: string }
  | { type: "pin"; id: string }
  | { type: "close"; id: string }
  | { type: "reopen" }
  | { type: "reorder"; from: number; to: number }
  | { type: "back" }
  | { type: "forward" };

export const initialJournalTabsState: JournalTabsState = {
  tabs: normalizeJournalSessionTabs(undefined),
  activeTabId: JOURNAL_HOME_TAB_ID,
  closed: [],
};

export function journalTargetKey(target: JournalTabTarget) {
  return target.kind === "tag" ? `tag:${target.tag}` : `view:${target.view}`;
}

function activeIndex(state: JournalTabsState) {
  return Math.max(
    0,
    state.tabs.findIndex((tab) => tab.id === state.activeTabId),
  );
}

export function activeJournalTab(state: JournalTabsState) {
  return state.tabs[activeIndex(state)] ?? state.tabs[0];
}

function navigateHistory(
  state: JournalTabsState,
  direction: "back" | "forward",
): JournalTabsState {
  const index = activeIndex(state);
  const tab = state.tabs[index];
  const source = direction === "back" ? tab?.back : tab?.forward;
  const target = source?.at(-1);
  if (!tab || !target) return state;
  const tabs = [...state.tabs];
  tabs[index] = {
    ...tab,
    target,
    back:
      direction === "back"
        ? tab.back.slice(0, -1)
        : [...tab.back, tab.target].slice(-HISTORY_LIMIT),
    forward:
      direction === "forward"
        ? tab.forward.slice(0, -1)
        : [...tab.forward, tab.target].slice(-HISTORY_LIMIT),
  };
  return { ...state, tabs };
}

export function journalTabsReducer(
  state: JournalTabsState,
  action: JournalTabsAction,
): JournalTabsState {
  switch (action.type) {
    case "restore": {
      const tabs = normalizeJournalSessionTabs(action.tabs);
      const activeTabId = tabs.some((tab) => tab.id === action.activeTabId)
        ? (action.activeTabId ?? tabs[0].id)
        : tabs[0].id;
      return { tabs, activeTabId, closed: [] };
    }
    case "navigate": {
      const index = activeIndex(state);
      const tab = state.tabs[index];
      if (
        !tab ||
        journalTargetKey(tab.target) === journalTargetKey(action.target)
      )
        return state;
      const tabs = [...state.tabs];
      tabs[index] = {
        ...tab,
        target: action.target,
        back: [...tab.back, tab.target].slice(-HISTORY_LIMIT),
        forward: [],
      };
      return { ...state, tabs };
    }
    case "open-pinned":
      return {
        ...state,
        tabs: [
          ...state.tabs,
          {
            id: action.id,
            target: action.target,
            back: [],
            forward: [],
            preview: false,
          },
        ],
        activeTabId: action.id,
      };
    case "open-preview": {
      const preview = {
        id: action.id,
        target: action.target,
        back: [],
        forward: [],
        preview: true,
      };
      const previewIndex = state.tabs.findIndex((tab) => tab.preview);
      if (previewIndex < 0)
        return {
          ...state,
          tabs: [...state.tabs, preview],
          activeTabId: action.id,
        };
      const tabs = [...state.tabs];
      tabs[previewIndex] = preview;
      return { ...state, tabs, activeTabId: action.id };
    }
    case "activate":
      return state.tabs.some((tab) => tab.id === action.id)
        ? { ...state, activeTabId: action.id }
        : state;
    case "pin":
      return {
        ...state,
        tabs: state.tabs.map((tab) =>
          tab.id === action.id ? { ...tab, preview: false } : tab,
        ),
      };
    case "close": {
      const index = state.tabs.findIndex((tab) => tab.id === action.id);
      const removed = state.tabs[index];
      if (!removed || state.tabs.length === 1) return state;
      const tabs = state.tabs.filter((tab) => tab.id !== action.id);
      return {
        tabs,
        activeTabId:
          state.activeTabId === action.id
            ? (tabs[index]?.id ?? tabs[index - 1]?.id ?? tabs[0].id)
            : state.activeTabId,
        closed: [{ tab: removed, index }, ...state.closed].slice(
          0,
          CLOSED_TAB_LIMIT,
        ),
      };
    }
    case "reopen": {
      const restored = state.closed[0];
      if (!restored) return state;
      const tabs = [...state.tabs];
      tabs.splice(Math.min(restored.index, tabs.length), 0, restored.tab);
      return {
        tabs,
        activeTabId: restored.tab.id,
        closed: state.closed.slice(1),
      };
    }
    case "reorder": {
      if (
        action.from < 0 ||
        action.from >= state.tabs.length ||
        action.to < 0 ||
        action.to >= state.tabs.length ||
        action.from === action.to
      )
        return state;
      const tabs = [...state.tabs];
      const [tab] = tabs.splice(action.from, 1);
      if (!tab) return state;
      tabs.splice(action.to, 0, tab);
      return { ...state, tabs };
    }
    case "back":
      return navigateHistory(state, "back");
    case "forward":
      return navigateHistory(state, "forward");
    default:
      return state;
  }
}

export function cycleJournalTab(state: JournalTabsState, delta: number) {
  const index = activeIndex(state);
  return state.tabs[(index + delta + state.tabs.length) % state.tabs.length]
    ?.id;
}

export function journalTabId() {
  return globalThis.crypto?.randomUUID?.() ?? `journal-${Date.now()}`;
}
