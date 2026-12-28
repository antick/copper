import { useState } from "react";

/** Text that was not sent, for this run of the app. */
const drafts = new Map<string, string>();

type Next = string | undefined | ((now?: string) => string | undefined);

/**
 * Text that waits for its own issue while the user looks at another one. The
 * component needs another React key for another draft.
 */
export function useDraft(key: string) {
  const [text, setText] = useState(() => drafts.get(key));
  const change = (next: Next) => {
    // Also right after the issue is closed, when a save of it ends.
    const value = typeof next === "function" ? next(drafts.get(key)) : next;
    if (value === undefined) drafts.delete(key);
    else drafts.set(key, value);
    setText(value);
  };
  return [text, change] as const;
}

export const forgetDrafts = () => drafts.clear();
