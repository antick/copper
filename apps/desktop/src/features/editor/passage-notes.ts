import {
  Compartment,
  StateEffect,
  StateField,
  type Text,
} from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";

export interface Passage {
  id: string;
  from: number;
  quote: string;
  instruction: string;
}

export function selectedPassage(view: EditorView): Passage | null {
  const { from, to } = view.state.selection.main;
  const raw = view.state.doc.sliceString(from, to);
  const quote = raw.trim();
  if (!quote) return null;
  return {
    id: crypto.randomUUID(),
    from: from + raw.length - raw.trimStart().length,
    quote,
    instruction: "",
  };
}

export function matches(doc: Text, passage: Passage) {
  return (
    passage.from >= 0 &&
    passage.from + passage.quote.length <= doc.length &&
    doc.sliceString(passage.from, passage.from + passage.quote.length) ===
      passage.quote
  );
}

export const replacePassages = StateEffect.define<Passage[]>();
export const passages = StateField.define<Passage[]>({
  create: () => [],
  update(rows, tr) {
    for (const effect of tr.effects)
      if (effect.is(replacePassages)) return effect.value;
    if (!tr.docChanged) return rows;
    let moved = false;
    const mapped = rows.map((row) => {
      // Never search for another occurrence if this one was edited.
      if (row.from < 0) return row;
      const from = tr.changes.mapPos(row.from, 1);
      const to = tr.changes.mapPos(row.from + row.quote.length, -1);
      const valid =
        to - from === row.quote.length && matches(tr.newDoc, { ...row, from });
      if (valid && from === row.from) return row;
      moved = true;
      return { ...row, from: valid ? from : -1 };
    });
    return moved ? mapped : rows;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (rows) =>
      Decoration.set(
        rows
          .filter((row) => row.from >= 0)
          .map((row) =>
            Decoration.mark({
              class: "cm-copper-passage",
              attributes: { title: row.instruction },
            }).range(row.from, row.from + row.quote.length),
          ),
        true,
      ),
    ),
});

export function loadPassages(saved: string | null, doc?: Text): Passage[] {
  const rows: unknown = JSON.parse(saved ?? "[]");
  if (
    !Array.isArray(rows) ||
    !rows.every(
      (row) =>
        row &&
        typeof row.id === "string" &&
        typeof row.quote === "string" &&
        row.quote.trim() &&
        Number.isSafeInteger(row.from) &&
        typeof row.instruction === "string",
    )
  )
    throw new Error("Invalid annotations");
  return rows.map((row) =>
    !doc || matches(doc, row) ? row : { ...row, from: -1 },
  );
}

export function installPassages(
  view: EditorView,
  key: string,
  changed: (rows: Passage[]) => void,
  error: (message: string) => void,
) {
  const compartment = new Compartment();
  let saved: string | null;
  let initial: Passage[];
  try {
    saved = localStorage.getItem(key);
    initial = loadPassages(saved, view.state.doc);
  } catch {
    error("Couldn’t read annotations on this device.");
    return;
  }
  const listener = EditorView.updateListener.of((update) => {
    const rows = update.state.field(passages, false);
    const previous = update.startState.field(passages, false);
    if (!rows || previous === rows) return;
    changed(rows);
    if (!previous) return;
    try {
      if (localStorage.getItem(key) !== saved) {
        error(
          "Annotations changed in another editor. Reopen the note to load them.",
        );
        return;
      }
      const next = rows.length ? JSON.stringify(rows) : null;
      if (next === null) localStorage.removeItem(key);
      else localStorage.setItem(key, next);
      saved = next;
    } catch {
      error("Couldn’t save annotations on this device.");
    }
  });
  view.dispatch({
    effects: [
      StateEffect.appendConfig.of(compartment.of([passages, listener])),
      replacePassages.of(initial),
    ],
  });
  return () => {
    if (view.dom.isConnected)
      view.dispatch({ effects: compartment.reconfigure([]) });
  };
}
