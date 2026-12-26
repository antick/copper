import type { EditorView } from "@codemirror/view";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { showNotice } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import { SELECTION_EVENT } from "@/features/editor/outline-event";
import {
  type Passage,
  passages,
  replacePassages,
  selectedPassage,
} from "./passage-notes";

const phraseAt = (view: EditorView, position: number) =>
  view.state
    .field(passages, false)
    ?.find(
      (row) =>
        row.versions &&
        row.from >= 0 &&
        position >= row.from &&
        position <= row.from + row.quote.length,
    );

function change(view: EditorView, id: string, next: Passage | null) {
  return replacePassages.of(
    view.state
      .field(passages)
      .flatMap((row) => (row.id === id ? (next ? [next] : []) : [row])),
  );
}

/** Keeps the text of a phrase as a version and lets the user write another. */
export function addVersion(view: EditorView): boolean {
  if (view.state.readOnly || !view.state.field(passages, false)) return false;
  const { main } = view.state.selection;
  const known = phraseAt(view, main.head);
  const row = known ?? selectedPassage(view);
  if (!row || row.quote.includes("\n\n")) {
    showNotice({ text: "Select a phrase in one paragraph first." });
    return true;
  }
  const next: Passage = {
    ...row,
    versions: [...(row.versions ?? []), row.quote].filter(
      (text, index, all) => all.indexOf(text) === index,
    ),
    open: true,
  };
  view.dispatch({
    effects: known
      ? change(view, row.id, next)
      : replacePassages.of([...view.state.field(passages), next]),
    selection: { anchor: row.from, head: row.from + row.quote.length },
  });
  view.focus();
  showNotice({
    text: "Copper keeps this version. Write another one in its place.",
  });
  return true;
}

/** Puts another version in the text. The one there now becomes a version. */
export function putVersion(view: EditorView, row: Passage, text: string) {
  const versions = [
    ...(row.versions ?? []).filter((item) => item !== text),
    ...(row.quote.trim() ? [row.quote] : []),
  ].filter((item, index, all) => all.indexOf(item) === index);
  view.dispatch({
    changes: { from: row.from, to: row.from + row.quote.length, insert: text },
    effects: change(view, row.id, {
      ...row,
      quote: text,
      versions,
      open: false,
    }),
    selection: { anchor: row.from + text.length },
    userEvent: "input.version",
  });
  view.focus();
}

/** Lists the versions of the phrase with the cursor. */
export function PhraseVersions({ view }: { view: EditorView }) {
  const [shown, setShown] = useState<{
    row: Passage;
    left: number;
    top: number;
  }>();
  useEffect(() => {
    const read = () => {
      const { main } = view.state.selection;
      const row = main.empty ? phraseAt(view, main.head) : undefined;
      const others = row?.versions?.filter((text) => text !== row.quote);
      const at = row && others?.length ? view.coordsAtPos(row.from) : null;
      setShown(
        row && at
          ? {
              row,
              left: Math.min(at.left, window.innerWidth - 316),
              top: at.bottom + 6,
            }
          : undefined,
      );
    };
    const hide = () => setShown(undefined);
    view.dom.addEventListener(SELECTION_EVENT, read);
    view.scrollDOM.addEventListener("scroll", hide, { passive: true });
    return () => {
      view.dom.removeEventListener(SELECTION_EVENT, read);
      view.scrollDOM.removeEventListener("scroll", hide);
    };
  }, [view]);
  if (!shown || view.state.readOnly) return null;
  const { row, left, top } = shown;
  const others = (row.versions ?? []).filter((text) => text !== row.quote);
  return createPortal(
    <section
      className="copper-phrase-versions"
      aria-label="Versions of this phrase"
      style={{ left, top }}
      // A click must not take the cursor from the note.
      onMouseDown={(event) => event.preventDefault()}
    >
      <strong>Other versions</strong>
      {others.map((text) => (
        <div key={text}>
          <button
            type="button"
            onClick={() => {
              setShown(undefined);
              putVersion(view, row, text);
            }}
          >
            {text}
          </button>
          <IconButton
            label="Remove this version"
            onClick={() => {
              const versions = others.filter((item) => item !== text);
              const next = versions.length ? { ...row, versions } : null;
              view.dispatch({ effects: change(view, row.id, next) });
              setShown(next ? { ...shown, row: next } : undefined);
            }}
          >
            <X size={12} />
          </IconButton>
        </div>
      ))}
      <button
        type="button"
        className="copper-text-button"
        onClick={() => {
          setShown(undefined);
          addVersion(view);
        }}
      >
        Keep this one and write another
      </button>
      <button
        type="button"
        className="copper-text-button"
        onClick={() => {
          view.dispatch({ effects: change(view, row.id, null) });
          setShown(undefined);
        }}
      >
        Use this one and forget the rest
      </button>
    </section>,
    document.body,
  );
}
