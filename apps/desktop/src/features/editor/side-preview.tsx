import type { EditorView } from "@codemirror/view";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { OUTLINE_EVENT } from "@/features/editor/outline-event";
import type { EmbedContext } from "@/features/embeds/embed-view";
import "./side-preview.css";

const KEY = "copper:side-preview";
const listeners = new Set<() => void>();
const isOn = () => localStorage.getItem(KEY) === "on";

/** Shows the Markdown of a note with its result beside it. */
export function toggleSidePreview() {
  localStorage.setItem(KEY, isOn() ? "off" : "on");
  for (const listener of listeners) listener();
}
export const useSidePreview = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, isOn);

const TYPING_MS = 220;

/** Blocks of the result with the source lines that they come from. */
const blocksIn = (host: HTMLElement) =>
  [...host.querySelectorAll<HTMLElement>("[data-source-start]")].map(
    (element) => ({
      element,
      start: Number(element.dataset.sourceStart),
      end: Number(element.dataset.sourceEnd),
    }),
  );

/** The result of a note, which follows its editor in text and place. */
export function SidePreview({
  view,
  context,
  properties,
}: {
  view: EditorView;
  context: EmbedContext;
  /** Length of the properties, which the result leaves out. */
  properties: (text: string) => number;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const latest = useRef({ context, properties });
  latest.current = { context, properties };

  useEffect(() => {
    let stop: (() => void) | undefined;
    let timer = 0;
    let live = true;
    let first = 0;
    const draw = async () => {
      const { fillEmbed } = await import("@/features/embeds/embed-content");
      const host = body.current;
      if (!live || !host) return;
      const text = view.state.doc.toString();
      const skip = latest.current.properties(text);
      first = text.slice(0, skip).split("\n").length - 1;
      stop?.();
      const { context: now } = latest.current;
      stop = fillEmbed(host, text.slice(skip), now.path, now, [now.path]);
      follow();
    };
    /** Which of the two the user scrolls. The other one follows. */
    let lead: "editor" | "result" = "editor";
    const follow = () => {
      const frame = scroll.current;
      const host = body.current;
      if (!frame || !host) return;
      const blocks = blocksIn(host);
      const editor = view.scrollDOM;
      const home = frame.getBoundingClientRect().top - frame.scrollTop;
      const topOf = (element: HTMLElement) =>
        element.getBoundingClientRect().top - home;
      if (lead === "editor") {
        if (editor.scrollTop < 4) {
          frame.scrollTop = 0;
          return;
        }
        const top = view.lineBlockAtHeight(
          editor.getBoundingClientRect().top - view.documentTop,
        );
        const line = view.state.doc.lineAt(top.from).number - first;
        const block =
          blocks.filter(({ start }) => start <= line).at(-1) ?? blocks[0];
        if (!block) return;
        const share =
          (line - block.start) / Math.max(1, block.end - block.start + 1);
        frame.scrollTop =
          topOf(block.element) +
          block.element.offsetHeight * Math.min(1, Math.max(0, share)) -
          12;
        return;
      }
      const block = blocks.find(
        ({ element }) =>
          topOf(element) + element.offsetHeight > frame.scrollTop + 12,
      );
      if (!block) return;
      const line = Math.min(view.state.doc.lines, block.start + first);
      editor.scrollTop = view.lineBlockAt(view.state.doc.line(line).from).top;
    };
    const change = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void draw(), TYPING_MS);
    };
    const frame = scroll.current;
    const editor = view.scrollDOM;
    const leads = (side: typeof lead) => () => {
      lead = side;
    };
    const [byEditor, byResult] = [leads("editor"), leads("result")];
    const scrolled = (side: typeof lead) => () => {
      if (lead === side) follow();
    };
    const [onEditor, onResult] = [scrolled("editor"), scrolled("result")];
    for (const name of ["wheel", "pointerdown", "keydown"]) {
      editor.addEventListener(name, byEditor, { passive: true });
      frame?.addEventListener(name, byResult, { passive: true });
    }
    editor.addEventListener("scroll", onEditor, { passive: true });
    frame?.addEventListener("scroll", onResult, { passive: true });
    view.dom.addEventListener(OUTLINE_EVENT, change);
    void draw();
    return () => {
      live = false;
      window.clearTimeout(timer);
      stop?.();
      view.dom.removeEventListener(OUTLINE_EVENT, change);
      for (const name of ["wheel", "pointerdown", "keydown"]) {
        editor.removeEventListener(name, byEditor);
        frame?.removeEventListener(name, byResult);
      }
      editor.removeEventListener("scroll", onEditor);
      frame?.removeEventListener("scroll", onResult);
    };
  }, [view]);

  return (
    <section
      ref={scroll}
      className="copper-side-preview"
      aria-label="Result"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: The keyboard scrolls it.
      tabIndex={0}
    >
      <div ref={body} className="note-embed-body" />
    </section>
  );
}
