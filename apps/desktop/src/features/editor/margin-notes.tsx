import type { EditorView } from "@codemirror/view";
import { MessageSquare } from "lucide-react";
import { useEffect, useState } from "react";
import { type Passage, passages, replacePassages } from "./passage-notes";
import "./margin-notes.css";

interface Placed {
  row: Passage;
  top: number;
}

/** Comments beside their passages, as marks that open. */
export function MarginNotes({
  view,
  rows,
  onList,
}: {
  view: EditorView;
  rows: Passage[];
  onList: () => void;
}) {
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [open, setOpen] = useState<string>();
  useEffect(() => {
    let frame = 0;
    const read = () => {
      const home = view.dom
        .closest(".copper-editor-document")
        ?.getBoundingClientRect();
      if (!home) return;
      let last = -40;
      setPlaced(
        rows
          .filter(({ from }) => from >= 0 && from <= view.state.doc.length)
          .sort((a, b) => a.from - b.from)
          .flatMap((row) => {
            const at = view.coordsAtPos(row.from);
            if (!at) return [];
            const top = at.top - home.top;
            if (top < 0 || top > home.height - 24) return [];
            // Marks of the same line stand below each other.
            last = Math.max(top, last + 26);
            return [{ row, top: last }];
          }),
      );
    };
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    later();
    view.scrollDOM.addEventListener("scroll", later, { passive: true });
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(later);
    observer?.observe(view.contentDOM);
    return () => {
      cancelAnimationFrame(frame);
      view.scrollDOM.removeEventListener("scroll", later);
      observer?.disconnect();
    };
  }, [view, rows]);
  if (!placed.length) return null;
  return (
    <aside className="copper-margin-notes" aria-label="Comments">
      {placed.map(({ row, top }) => (
        <div
          key={row.id}
          style={{ top }}
          data-open={open === row.id || undefined}
        >
          <button
            type="button"
            aria-expanded={open === row.id}
            aria-label={`Comment: ${row.instruction}`}
            title={row.instruction}
            onClick={() => setOpen(open === row.id ? undefined : row.id)}
          >
            <MessageSquare size={14} strokeWidth={1.75} aria-hidden />
          </button>
          {open === row.id ? (
            <section>
              <q>{row.quote}</q>
              <p>{row.instruction}</p>
              <footer>
                <button
                  type="button"
                  className="copper-text-button"
                  onClick={onList}
                >
                  All comments
                </button>
                <button
                  type="button"
                  className="copper-text-button"
                  onClick={() => {
                    setOpen(undefined);
                    view.dispatch({
                      effects: replacePassages.of(
                        view.state
                          .field(passages)
                          .filter((item) => item.id !== row.id),
                      ),
                    });
                    view.focus();
                  }}
                >
                  Done
                </button>
              </footer>
            </section>
          ) : null}
        </div>
      ))}
    </aside>
  );
}
