import type { EditorView } from "@codemirror/view";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { countWords, readingMinutes } from "../../../shared/count-words";
import { SELECTION_EVENT } from "./outline-event";

let text = "";
const listeners = new Set<() => void>();
function publish(next: string) {
  if (next === text) return;
  text = next;
  for (const listener of listeners) listener();
}

const plural = (count: number, one: string) =>
  `${count.toLocaleString()} ${one}${count === 1 ? "" : "s"}`;

export function noteCount(
  source: string,
  selected: string,
  cursors = 1,
): string {
  if (cursors > 1) return `${cursors} cursors`;
  if (selected.trim())
    return `${plural(countWords(selected), "word")} selected`;
  const words = countWords(source);
  return `${plural(words, "word")} · ${readingMinutes(words)} min`;
}

/** Counts the words of the note that is being written, for the status bar. */
export function usePublishNoteCount(
  view: EditorView | null,
  active: boolean,
  /** Hears how many words the note has while it is open. */
  written?: (words: number) => void,
) {
  const latest = useRef(written);
  latest.current = written;
  useEffect(() => {
    if (!view || !active) return;
    let timer = 0;
    const count = () => {
      const { doc, selection } = view.state;
      const { from, to } = selection.main;
      latest.current?.(countWords(doc.toString()));
      publish(
        noteCount(
          doc.toString(),
          doc.sliceString(from, to),
          selection.ranges.length,
        ),
      );
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(count, 250);
    };
    count();
    view.dom.addEventListener(SELECTION_EVENT, later);
    return () => {
      window.clearTimeout(timer);
      view.dom.removeEventListener(SELECTION_EVENT, later);
      publish("");
    };
  }, [view, active]);
}

export function useNoteCount(): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => text,
  );
}
