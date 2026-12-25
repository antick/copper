import type { EditorView } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
import {
  goToHeading,
  headingAt,
  type NoteHeading,
  noteHeadings,
} from "@/features/editor/extensions/note-headings";
import { OUTLINE_EVENT } from "@/features/editor/outline-event";

const MAX_TICKS = 40;

/** Short lines at the edge of a note, one for each heading. */
export function NoteOutline({ view }: { view: EditorView }) {
  const [headings, setHeadings] = useState<NoteHeading[]>(() =>
    noteHeadings(view.state),
  );
  const [active, setActive] = useState<number>();
  const list = useRef(headings);
  list.current = headings;

  useEffect(() => {
    let timer = 0;
    let frame = 0;
    const read = () => setHeadings(noteHeadings(view.state));
    const onChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, 200);
    };
    const follow = () => {
      frame = 0;
      const { scrollTop } = view.scrollDOM;
      const top = view.lineBlockAtHeight(scrollTop + 24).from;
      setActive((headingAt(list.current, top) ?? list.current[0])?.from);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(follow);
    };
    read();
    onScroll();
    view.dom.addEventListener(OUTLINE_EVENT, onChange);
    view.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      view.dom.removeEventListener(OUTLINE_EVENT, onChange);
      view.scrollDOM.removeEventListener("scroll", onScroll);
    };
  }, [view]);

  if (headings.length < 2) return null;
  const top = Math.min(...headings.map(({ level }) => level));
  const current = headings.some(({ from }) => from === active)
    ? active
    : headings[0]?.from;
  return (
    <nav className="copper-note-outline" aria-label="Note outline">
      <div className="copper-note-outline-ticks" aria-hidden="true">
        {headings.slice(0, MAX_TICKS).map((heading) => (
          <i
            key={heading.from}
            data-level={Math.min(heading.level - top, 2)}
            data-active={heading.from === current || undefined}
          />
        ))}
      </div>
      <ol className="copper-menu">
        {headings.map((heading) => (
          <li key={heading.from}>
            <button
              type="button"
              className="copper-menu-item"
              aria-current={heading.from === current ? "location" : undefined}
              style={{ paddingLeft: 8 + Math.min(heading.level - top, 3) * 12 }}
              onClick={() => {
                // A heading can have moved since the list was read.
                const at = noteHeadings(view.state).find(
                  ({ from, text }) =>
                    from === heading.from || text === heading.text,
                );
                if (at) goToHeading(view, at.from);
              }}
            >
              {heading.text}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
