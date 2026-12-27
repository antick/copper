/** Folds that are still there the next time a note opens. */
import {
  codeFolding,
  foldable,
  foldEffect,
  foldedRanges,
  unfoldAll,
  unfoldEffect,
} from "@codemirror/language";
import type { EditorState, StateEffect } from "@codemirror/state";
import { EditorView, ViewPlugin } from "@codemirror/view";
import {
  headingAt,
  noteHeadings,
} from "@/features/editor/extensions/note-headings";
import { shouldLimitDecorations } from "@/features/editor/extensions/performance-mode";

/** Notes whose folds are kept. The oldest one makes place for a new one. */
const NOTES = 300;
const KEY = "copper:folds";

/** Folded lines by note. A line keeps its text, because its place can move. */
type Store = [note: string, lines: string[]][];

/** What the folds of a note are kept under. */
export const foldPlace = (vaultId: string, path: string) =>
  `${vaultId}:${path}`;

function read(): Store {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? (value as Store) : [];
  } catch {
    return [];
  }
}

/** Keeps the folds of a note, or of the notes in a folder, at a new place. */
export function moveFolds(vaultId: string, from: string, to: string) {
  const moved = read().map(([name, lines]): Store[number] => {
    const path = name.startsWith(`${vaultId}:`)
      ? name.slice(vaultId.length + 1)
      : "";
    return path === from || path.startsWith(`${from}/`)
      ? [foldPlace(vaultId, to + path.slice(from.length)), lines]
      : [name, lines];
  });
  try {
    // The last entry of a name is the newest one.
    localStorage.setItem(KEY, JSON.stringify([...new Map(moved)]));
  } catch {
    // Folds are only a comfort, so a full store is no problem.
  }
}

function write(note: string, lines: string[]) {
  const rest = read().filter(([name]) => name !== note);
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify(
        lines.length ? [...rest, [note, lines]].slice(-NOTES) : rest,
      ),
    );
  } catch {
    // Folds are only a comfort, so a full store is no problem.
  }
}

function foldedLines(state: EditorState): string[] {
  const lines: string[] = [];
  foldedRanges(state).between(0, state.doc.length, (from) => {
    lines.push(state.doc.lineAt(from).text);
  });
  return lines;
}

export function lastingFolds(note: string) {
  return ViewPlugin.define((view) => {
    // Callouts that start closed fold first, and must not replace these.
    const wanted = read().find(([name]) => name === note)?.[1] ?? [];
    let restored = false;
    // The first drawing has to end before the folds can be put back.
    const timer = window.setTimeout(() => {
      restored = true;
      if (!wanted.length) return;
      const left = [...wanted];
      const { state } = view;
      const effects: StateEffect<unknown>[] = [];
      for (let number = 1; number <= state.doc.lines && left.length; number++) {
        const line = state.doc.line(number);
        const at = left.indexOf(line.text);
        if (at < 0) continue;
        const range = foldable(state, line.from, line.to);
        if (!range) continue;
        left.splice(at, 1);
        effects.push(foldEffect.of(range));
      }
      if (effects.length) view.dispatch({ effects });
    });
    return {
      update(update) {
        if (
          update.transactions.some(({ effects }) =>
            effects.some(
              (effect) => effect.is(foldEffect) || effect.is(unfoldEffect),
            ),
          )
        ) {
          const lines = foldedLines(update.state);
          // Folds that are not back yet are kept too.
          const waiting = restored
            ? []
            : wanted.filter((line) => !lines.includes(line));
          write(note, [...lines, ...waiting]);
        }
      },
      destroy: () => window.clearTimeout(timer),
    };
  });
}

/** Folds every section of a level, and opens the ones above it. */
export const foldToLevel = (level: number) => (view: EditorView) => {
  const { state } = view;
  if (shouldLimitDecorations(state)) return false;
  unfoldAll(view);
  const effects = noteHeadings(view.state).flatMap((heading) => {
    if (heading.level !== level) return [];
    const line = view.state.doc.lineAt(heading.from);
    const range = foldable(view.state, line.from, line.to);
    return range ? [foldEffect.of(range)] : [];
  });
  if (effects.length) view.dispatch({ effects });
  return true;
};

/** Folds the section of the cursor, or opens it again. */
export function foldHere(view: EditorView): boolean {
  const { state } = view;
  const { head } = state.selection.main;
  const heading = headingAt(noteHeadings(state), state.doc.lineAt(head).to);
  const line = state.doc.lineAt(heading?.from ?? head);
  let folded: { from: number; to: number } | undefined;
  foldedRanges(state).between(line.from, line.to, (from, to) => {
    folded = { from, to };
  });
  const range = folded ?? foldable(state, line.from, line.to);
  if (!range) return false;
  view.dispatch({
    effects: (folded ? unfoldEffect : foldEffect).of(range),
    // The cursor can't stay in text that is out of sight.
    ...(folded ? {} : { selection: { anchor: line.to } }),
  });
  return true;
}

export const foldedText = [
  codeFolding({
    preparePlaceholder: (state, { from, to }) =>
      state.doc.lineAt(to).number - state.doc.lineAt(from).number,
    placeholderDOM(_view, onclick, lines: number) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cm-copper-fold";
      const count = `${lines} ${lines === 1 ? "line" : "lines"}`;
      button.textContent = `… ${count}`;
      button.setAttribute("aria-label", `Show ${count}`);
      button.onclick = onclick;
      return button;
    },
  }),
  EditorView.baseTheme({
    ".cm-copper-fold": {
      margin: "0 6px",
      border: "0",
      borderRadius: "5px",
      padding: "1px 7px",
      background: "var(--accent-muted)",
      color: "var(--accent)",
      font: "11px var(--font-sans, sans-serif)",
      cursor: "pointer",
      verticalAlign: "middle",
    },
  }),
];
