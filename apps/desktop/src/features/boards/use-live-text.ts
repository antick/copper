import { useRef, useState } from "react";

/**
 * Edits a label or text in place. Every keystroke goes to the board, so
 * closing it never loses what was typed, and the whole edit is one undo step.
 */
export function useLiveText(
  value: string,
  update: (value: string, live: boolean) => void,
) {
  const [draft, setDraft] = useState<string | null>(null);
  const original = useRef(value);
  function end(next: string) {
    if (draft === null) return;
    setDraft(null);
    if (draft !== original.current) update(next, false);
  }
  return {
    editing: draft !== null,
    draft: draft ?? "",
    start: () => {
      original.current = value;
      setDraft(value);
    },
    change: (next: string) => {
      setDraft(next);
      update(next, true);
    },
    commit: () => end(draft ?? ""),
    cancel: () => end(original.current),
  };
}
