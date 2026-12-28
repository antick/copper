import { EditorView } from "@codemirror/view";
import { useLayoutEffect } from "react";
import { followReading } from "../library/reading-place";
import { matchPosition } from "../search/match-position";
import { renderedHeading } from "./heading-resolver";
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
  const stopFollowing = followReading(vault, path, scroll);
  window.addEventListener(NOTE_HEADING_EVENT, restore);
  return () => {
    stopFollowing();
    window.removeEventListener(NOTE_HEADING_EVENT, restore);
    cancelAnimationFrame(frame);
    views.delete(id);
  };
}

function normalized(text: string) {
  return text
    .replace(/\[\[([^|\]]+\|)?([^\]]+)\]\]/g, "$2")
    .replace(/[*_`~]/g, "")
    .trim()
    .toLowerCase();
}

/** Markdown block ranges are one-based here. Prefer the innermost matching block. */
function sourceBlock(scroll: HTMLElement, line: number) {
  return [...scroll.querySelectorAll<HTMLElement>("[data-source-start]")]
    .reverse()
    .find(
      (node) =>
        Number(node.dataset.sourceStart) <= line &&
        Number(node.dataset.sourceEnd) >= line,
    );
}

function passageTarget(
  scroll: HTMLElement,
  source: string,
  line: number,
  text: string,
) {
  if (line && source.split(/\r?\n/, line)[line - 1]?.includes(text)) {
    const block = sourceBlock(scroll, line);
    if (block) return block;
  }
  if (!line && source) {
    const { at, length } = matchPosition(source, text);
    if (at >= 0) {
      const block = sourceBlock(scroll, source.slice(0, at).split("\n").length);
      if (block) {
        const cells = [...block.querySelectorAll<HTMLElement>("th,td")];
        if (!cells.length) return block;
        // An earlier cell may contain just one word of the matched phrase.
        const term = source.slice(at, at + length);
        return (
          cells.find(
            (cell) =>
              matchPosition(cell.textContent ?? "", text, "phrase").at >= 0,
          ) ??
          cells.find(
            (cell) => matchPosition(cell.textContent ?? "", term).at >= 0,
          ) ??
          block
        );
      }
    }
  }
  // Rendered-only matches (e.g. emphasis) must not include Copy or fold controls.
  const needle = normalized(text);
  let fallback: HTMLElement | undefined;
  for (const node of scroll.querySelectorAll<HTMLElement>(
    "p,li,pre,th,td,h1,h2,h3,h4,h5,h6",
  )) {
    let content = node.textContent ?? "";
    if (node.querySelector("button")) {
      const copy = node.cloneNode(true) as HTMLElement;
      for (const button of copy.querySelectorAll("button")) button.remove();
      content = copy.textContent ?? "";
    }
    if (line && needle && normalized(content).includes(needle)) return node;
    if (!line && !fallback && matchPosition(content, text).at >= 0)
      fallback = node;
  }
  return fallback;
}

export function trackReader(
  vault: string,
  path: string,
  scroll: HTMLElement,
  reveal: (node: HTMLElement) => void,
  source = "",
) {
  const stop = trackPosition(vault, path, scroll);
  let mounted = false;
  let shown: ResizeObserver | undefined;
  function locate() {
    shown?.disconnect();
    shown = undefined;
    // A page covers the tab, which can't scroll until it shows again.
    if (scroll.closest("[hidden]")) {
      shown = new ResizeObserver(() => {
        if (!scroll.closest("[hidden]")) locate();
      });
      shown.observe(scroll);
      return;
    }
    const heading = takeNoteHeading(vault, path);
    const line = takeNoteLine(vault, path);
    const text = heading ?? line?.raw;
    if (!text) return;
    const found = heading?.startsWith("^")
      ? [...scroll.querySelectorAll<HTMLElement>("[data-block]")].find(
          (block) => block.dataset.block === heading.slice(1),
        )
      : heading
        ? renderedHeading(
            scroll.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6"),
            heading,
          )
        : passageTarget(scroll, source, line?.line ?? 0, text);
    if (found) {
      if (mounted)
        window.dispatchEvent(
          new CustomEvent(SECTION_JUMP, { detail: { vault, path } }),
        );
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
  mounted = true;
  window.addEventListener(NOTE_HEADING_EVENT, locate);
  return () => {
    stop();
    shown?.disconnect();
    window.removeEventListener(NOTE_HEADING_EVENT, locate);
  };
}
export function showPassage(
  view: EditorView,
  query: string,
  line?: number,
  beforeJump?: () => void,
  column?: number,
) {
  const doc = view.state.doc;
  const expected = line && line <= doc.lines ? doc.line(line) : undefined;
  const { at, length } = line
    ? {
        at: expected?.text.includes(query)
          ? expected.from +
            (column !== undefined && expected.text.startsWith(query, column)
              ? column
              : expected.text.indexOf(query))
          : doc.toString().indexOf(query),
        length: query.length,
      }
    : matchPosition(doc.toString(), query);
  if (at < 0 || !query) return;
  beforeJump?.();
  view.dispatch({
    selection: { anchor: at, head: Math.min(doc.length, at + length) },
    effects: EditorView.scrollIntoView(at, { y: "center" }),
  });
}
