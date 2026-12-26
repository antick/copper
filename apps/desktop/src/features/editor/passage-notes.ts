import { invertedEffects, isolateHistory } from "@codemirror/commands";
import {
  Compartment,
  StateEffect,
  StateField,
  type Text,
  Transaction,
} from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
import type { SectionSwap } from "@/reader/render";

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

// A sync replaces the entire document, so ChangeSet.mapPos loses all interior
// offsets. Retain the unchanged edges, excluding any overlap where a deletion
// or insertion could have affected either copy of the same text.
function syncPositions(before: string, after: string) {
  const limit = Math.min(before.length, after.length);
  let prefix = 0;
  let suffix = 0;
  while (prefix < limit && before[prefix] === after[prefix]) prefix++;
  while (suffix < limit && before.at(-1 - suffix) === after.at(-1 - suffix))
    suffix++;
  const left = Math.min(prefix, limit - suffix);
  const right = before.length - Math.min(suffix, limit - prefix);
  return ({ from, quote }: Passage) => {
    if (before === after || from + quote.length <= left) return from;
    if (from >= right) return from + after.length - before.length;
    // Between edits only a quote unique in both versions identifies a passage.
    if (before.indexOf(quote) !== from || before.lastIndexOf(quote) !== from)
      return -1;
    const next = after.indexOf(quote);
    return next === after.lastIndexOf(quote) ? next : -1;
  };
}

const swapSections = StateEffect.define<SectionSwap>();
export function reorderSections(
  view: EditorView,
  text: string,
  swap: SectionSwap,
) {
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: text },
    effects: swapSections.of(swap),
    annotations: isolateHistory.of("full"),
  });
}

function movedPassage(
  row: Passage,
  before: Text,
  after: Text,
  { first, middle, end }: SectionSwap,
) {
  if (!matches(before, row)) return row;
  const start = before.lineAt(row.from);
  const last = before.lineAt(row.from + row.quote.length - 1).number;
  if (
    [first, middle, end].some(
      (boundary) => start.number < boundary && last >= boundary,
    )
  )
    return { ...row, from: -1 };
  if (start.number < first || start.number >= end) return row;
  const shift = start.number < middle ? end - middle : first - middle;
  const from = after.line(start.number + shift).from + row.from - start.from;
  return { ...row, from: matches(after, { ...row, from }) ? from : -1 };
}

const undoSwap = invertedEffects.of((tr) =>
  tr.effects.flatMap((effect) => {
    if (!effect.is(swapSections)) return [];
    const { first, middle, end } = effect.value;
    return [swapSections.of({ first, middle: first + end - middle, end })];
  }),
);

export const replacePassages = StateEffect.define<Passage[]>();
export const passages = StateField.define<Passage[]>({
  create: () => [],
  update(rows, tr) {
    for (const effect of tr.effects) {
      if (effect.is(replacePassages)) return effect.value;
      if (effect.is(swapSections))
        return rows.map((row) =>
          movedPassage(row, tr.startState.doc, tr.newDoc, effect.value),
        );
    }
    if (!tr.docChanged || !rows.length) return rows;
    const sync = tr.annotation(Transaction.remote)
      ? syncPositions(tr.startState.doc.toString(), tr.newDoc.toString())
      : null;
    let moved = false;
    const mapped = rows.map((row) => {
      // Never search for another occurrence if this one was edited.
      if (row.from < 0) return row;
      if (sync) {
        const from = sync(row);
        if (from === row.from) return row;
        moved = true;
        return { ...row, from };
      }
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
      StateEffect.appendConfig.of(
        compartment.of([passages, listener, undoSwap]),
      ),
      replacePassages.of(initial),
    ],
  });
  return () => {
    if (view.dom.isConnected)
      view.dispatch({ effects: compartment.reconfigure([]) });
  };
}
