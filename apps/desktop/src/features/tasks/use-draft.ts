import { useSyncExternalStore } from "react";

/** Text that was not sent, for this run of the app. */
const drafts = new Map<string, string>();
const listeners = new Set<() => void>();
const tell = () => {
  for (const listener of listeners) listener();
};
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

type Next = string | undefined | ((now?: string) => string | undefined);

/**
 * Text that waits for its own issue while the user looks at another one. An
 * issue that is open in a tab and over it has the same text in both.
 */
export function useDraft(key: string) {
  const text = useSyncExternalStore(listen, () => drafts.get(key));
  const change = (next: Next) => {
    const value = typeof next === "function" ? next(drafts.get(key)) : next;
    if (value === undefined) drafts.delete(key);
    else drafts.set(key, value);
    tell();
  };
  return [text, change] as const;
}

export function forgetDrafts() {
  drafts.clear();
  tell();
}
