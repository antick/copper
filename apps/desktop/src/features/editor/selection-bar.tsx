import type { EditorView } from "@codemirror/view";
import {
  Bold,
  Code,
  Highlighter,
  Italic,
  Link,
  type LucideIcon,
  RemoveFormatting,
  Sparkles,
  Strikethrough,
} from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Tooltip } from "@/components/ui/tooltip";
import { useAssistantReady } from "@/features/assistant/assistant-store";
import { activeFormats } from "@/features/editor/active-formats";
import { startRewrite } from "@/features/editor/extensions/rewrite";
import { applyMarkdownFormat } from "@/features/editor/markdown-format";
import { SELECTION_EVENT } from "@/features/editor/outline-event";
import { clearFormatting } from "@/features/editor/text-commands";
import "./format-bar.css";

const HEIGHT = 40;

interface Action {
  label: string;
  icon: LucideIcon;
  on?: string;
  run: (view: EditorView) => unknown;
}

const ACTIONS: Action[] = (
  [
    ["bold", "Bold", Bold],
    ["italic", "Italic", Italic],
    ["strike", "Strikethrough", Strikethrough],
    ["highlight", "Highlight", Highlighter],
    ["code", "Code", Code],
    ["link", "Link", Link],
  ] as const
).map(([id, label, icon]) => ({
  label,
  icon,
  on: id,
  run: (view) => applyMarkdownFormat(view, id),
}));

/** Formatting controls beside text that was just selected. */
export function SelectionBar({ view }: { view: EditorView }) {
  const [place, setPlace] = useState<{ left: number; top: number }>();
  const [active, setActive] = useState<ReadonlySet<string>>(new Set());
  const bar = useRef<HTMLDivElement>(null);
  const assistantReady = useAssistantReady();

  useEffect(() => {
    let timer = 0;
    let pressed = false;
    const read = () => {
      const { main, ranges } = view.state.selection;
      const text = view.state.sliceDoc(main.from, main.to);
      if (
        pressed ||
        main.empty ||
        ranges.length > 1 ||
        !text.trim() ||
        view.state.readOnly ||
        !(
          view.contentDOM === document.activeElement ||
          bar.current?.contains(document.activeElement)
        )
      )
        return setPlace(undefined);
      const start = view.coordsAtPos(main.from, 1);
      const end = view.coordsAtPos(main.to, -1);
      const box = view.scrollDOM.getBoundingClientRect();
      if (!start || !end || end.bottom < box.top || start.top > box.bottom)
        return setPlace(undefined);
      const above = start.top - HEIGHT - 8;
      const middle =
        end.top > start.bottom - 2 ? start.left : (start.left + end.right) / 2;
      setPlace({
        left: Math.max(box.left + 138, middle),
        top: above > Math.max(box.top, 0) ? above : end.bottom + 8,
      });
      setActive(activeFormats(view.state).text);
    };
    const later = () => {
      window.clearTimeout(timer);
      // Selecting with the keyboard goes in many small steps.
      timer = window.setTimeout(read, 180);
    };
    const down = (event: PointerEvent) => {
      if (bar.current?.contains(event.target as Node)) return;
      pressed = true;
      setPlace(undefined);
    };
    const up = () => {
      pressed = false;
      later();
    };
    const hide = () => setPlace(undefined);
    view.dom.addEventListener(SELECTION_EVENT, later);
    view.dom.addEventListener("focusout", later);
    view.scrollDOM.addEventListener("scroll", hide, { passive: true });
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    return () => {
      window.clearTimeout(timer);
      view.dom.removeEventListener(SELECTION_EVENT, later);
      view.dom.removeEventListener("focusout", later);
      view.scrollDOM.removeEventListener("scroll", hide);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
    };
  }, [view]);

  if (!place) return null;
  const actions: Action[] = [
    ...ACTIONS,
    { label: "Clear formatting", icon: RemoveFormatting, run: clearFormatting },
    ...(assistantReady
      ? [{ label: "Rewrite with AI", icon: Sparkles, run: startRewrite }]
      : []),
  ];
  function onKeyDown(event: KeyboardEvent) {
    const buttons = [...(bar.current?.querySelectorAll("button") ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape") view.focus();
    else if (event.key === "ArrowRight" || event.key === "ArrowLeft")
      buttons[
        (at + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) %
          buttons.length
      ]?.focus();
    else return;
    event.preventDefault();
  }
  return createPortal(
    <div
      ref={bar}
      className="copper-format-bar copper-selection-bar"
      role="toolbar"
      aria-label="Format selected text"
      style={{
        left: `clamp(8px, ${place.left}px - 130px, 100vw - 280px)`,
        top: place.top,
      }}
      onKeyDown={onKeyDown}
      // A click must not take the selection from the note.
      onMouseDown={(event) => event.preventDefault()}
    >
      {actions.map(({ label, icon: Icon, on, run }, index) => (
        <Tooltip key={label} content={label}>
          <button
            type="button"
            tabIndex={index ? -1 : 0}
            aria-label={label}
            aria-pressed={on ? active.has(on) : undefined}
            onClick={() => run(view)}
          >
            <Icon size={15} strokeWidth={1.75} aria-hidden />
          </button>
        </Tooltip>
      ))}
    </div>,
    document.body,
  );
}
