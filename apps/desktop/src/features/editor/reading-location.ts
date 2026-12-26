import { EditorView } from "@codemirror/view";
import { useLayoutEffect } from "react";
import { matchPosition } from "../search/match-position";
import {
  NOTE_HEADING_EVENT,
  takeNoteHeading,
  takeNoteLine,
} from "./note-heading-requests";

export const SECTION_JUMP = "copper:section-jump";
export type Location = { path: string; top?: number };
const views = new Map<string, HTMLElement>();
const pending = new Map<string, number>();
const key = (vault: string, path: string) => JSON.stringify([vault, path]);

export function captureLocation(vault: string, path: string): Location {
  return { path, top: views.get(key(vault, path))?.scrollTop };
}
export function restoreLocation(vault: string, { path, top }: Location) {
  if (top === undefined) return;
  pending.set(key(vault, path), top);
  window.dispatchEvent(new Event(NOTE_HEADING_EVENT));
}
export function useReadingLocation(
  view: EditorView | null,
  vault: string,
  path: string,
  reading: boolean,
) {
  useLayoutEffect(() => {
    if (!view || reading) return;
    return trackPosition(vault, path, view.scrollDOM);
  }, [view, vault, path, reading]);
}
function trackPosition(vault: string, path: string, scroll: HTMLElement) {
  const id = key(vault, path);
  views.set(id, scroll);
  let frame = 0;
  function restore() {
    const top = pending.get(id);
    if (top === undefined) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      pending.delete(id);
      scroll.scrollTop = top;
    });
  }
  restore();
  window.addEventListener(NOTE_HEADING_EVENT, restore);
  return () => {
    window.removeEventListener(NOTE_HEADING_EVENT, restore);
    cancelAnimationFrame(frame);
    views.delete(id);
  };
}

export function trackReader(
  vault: string,
  path: string,
  scroll: HTMLElement,
  reveal: (node: HTMLElement) => void,
) {
  const stop = trackPosition(vault, path, scroll);
  function locate() {
    const heading = takeNoteHeading(vault, path);
    const line = takeNoteLine(vault, path);
    const text = heading ?? line?.raw;
    if (!text) return;
    const needle = text
      .replace(/\[\[([^|\]]+\|)?([^\]]+)\]\]/g, "$2")
      .replace(/[*_`~]/g, "")
      .trim()
      .toLowerCase();
    const nodes = scroll.querySelectorAll<HTMLElement>(
      heading ? "h1,h2,h3,h4,h5,h6" : "p,li,pre,td,h1,h2,h3,h4,h5,h6",
    );
    const found =
      [...nodes].find((node) =>
        node.textContent?.toLowerCase().includes(needle),
      ) ??
      (line?.line === 0
        ? [...nodes].find(
            (node) => matchPosition(node.textContent ?? "", text).at >= 0,
          )
        : undefined);
    if (found) {
      reveal(found);
      found.scrollIntoView({ block: "center" });
      found.animate?.(
        [
          { backgroundColor: "var(--accent-muted)" },
          { backgroundColor: "transparent" },
        ],
        1200,
      );
    }
  }
  locate();
  window.addEventListener(NOTE_HEADING_EVENT, locate);
  return () => {
    stop();
    window.removeEventListener(NOTE_HEADING_EVENT, locate);
  };
}
export function showPassage(view: EditorView, query: string, line?: number) {
  const doc = view.state.doc;
  const expected = line && line <= doc.lines ? doc.line(line) : undefined;
  const { at, length } = line
    ? {
        at: expected?.text.includes(query)
          ? expected.from + expected.text.indexOf(query)
          : doc.toString().indexOf(query),
        length: query.length,
      }
    : matchPosition(doc.toString(), query);
  if (at < 0 || !query) return;
  view.dispatch({
    selection: { anchor: at, head: Math.min(doc.length, at + length) },
    effects: EditorView.scrollIntoView(at, { y: "center" }),
  });
}
