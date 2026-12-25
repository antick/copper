import type { EditorView } from "@codemirror/view";
import { useEffect, useState } from "react";
import type { QuietDim } from "@/features/editor/extensions/quiet-writing";
import { OUTLINE_EVENT } from "@/features/editor/outline-event";
import {
  setQuietDim,
  setQuietMode,
  useQuietMode,
} from "@/features/editor/quiet-mode";

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;
const words = (view: EditorView) =>
  view.state.doc
    .toString()
    .replace(FRONTMATTER, "")
    .match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;

/** The only controls on screen while writing quietly. */
export function QuietBar({ view }: { view: EditorView }) {
  const { dim } = useQuietMode();
  const [count, setCount] = useState(() => words(view));
  useEffect(() => {
    let timer = 0;
    const onChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setCount(words(view)), 300);
    };
    view.dom.addEventListener(OUTLINE_EVENT, onChange);
    return () => {
      window.clearTimeout(timer);
      view.dom.removeEventListener(OUTLINE_EVENT, onChange);
    };
  }, [view]);
  useEffect(() => {
    // Menus and search in the note use Escape first.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented)
        setQuietMode(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  return (
    <footer className="copper-quiet-bar">
      <span>{count === 1 ? "1 word" : `${count.toLocaleString()} words`}</span>
      <label>
        Highlight
        <select
          value={dim}
          onChange={(event) => {
            setQuietDim(event.target.value as QuietDim);
            view.focus();
          }}
        >
          <option value="sentence">Sentence</option>
          <option value="paragraph">Paragraph</option>
          <option value="off">Everything</option>
        </select>
      </label>
      <button type="button" onClick={() => setQuietMode(false)}>
        Leave <kbd>Esc</kbd>
      </button>
    </footer>
  );
}
