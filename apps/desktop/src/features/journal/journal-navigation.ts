import {
  type JournalNavigation,
  type JournalTarget,
  normalizeJournalNavigation,
} from "@/lib/copper/settings";

const HISTORY_LIMIT = 50;

export type JournalNavigationAction =
  | { type: "restore"; value?: unknown }
  | { type: "navigate"; target: JournalTarget }
  | { type: "back" }
  | { type: "forward" };

export const initialJournalNavigation: JournalNavigation =
  normalizeJournalNavigation(undefined);

export function journalTargetKey(target: JournalTarget) {
  if (target.kind === "day") return `day:${target.day}`;
  return target.kind === "tag" ? `tag:${target.tag}` : `view:${target.view}`;
}

/** Journal shows one view at a time with browser-style back and forward. */
export function journalNavigationReducer(
  state: JournalNavigation,
  action: JournalNavigationAction,
): JournalNavigation {
  switch (action.type) {
    case "restore":
      return normalizeJournalNavigation(action.value);
    case "navigate":
      if (journalTargetKey(state.target) === journalTargetKey(action.target))
        return state;
      return {
        target: action.target,
        back: [...state.back, state.target].slice(-HISTORY_LIMIT),
        forward: [],
      };
    case "back": {
      const target = state.back.at(-1);
      if (!target) return state;
      return {
        target,
        back: state.back.slice(0, -1),
        forward: [...state.forward, state.target].slice(-HISTORY_LIMIT),
      };
    }
    case "forward": {
      const target = state.forward.at(-1);
      if (!target) return state;
      return {
        target,
        back: [...state.back, state.target].slice(-HISTORY_LIMIT),
        forward: state.forward.slice(0, -1),
      };
    }
    default:
      return state;
  }
}
