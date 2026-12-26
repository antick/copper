import type { EditorView } from "@codemirror/view";

const LABEL = /\[\^([^\]\s]+)\]/g;

/**
 * Adds a footnote at the cursor with the next free number and goes to its
 * text at the end of the note. Selected words become that text.
 */
export function insertFootnote(view: EditorView): boolean {
  const { state } = view;
  if (state.readOnly) return false;
  const { doc } = state;
  const text = doc.toString();
  let number = 1;
  for (const [, label] of text.matchAll(LABEL))
    if (/^\d+$/.test(label)) number = Math.max(number, Number(label) + 1);
  const { from, to } = state.selection.main;
  const words = doc.sliceString(from, to).replace(/\s+/g, " ").trim();
  // A footnote sits right after the word it belongs to.
  let start = from;
  if (words) while (start > 0 && /[ \t]/.test(text[start - 1])) start--;
  const mark = `[^${number}]`;
  const rest = text.slice(to).trimEnd();
  const kept = to + rest.length;
  const last = (rest || text.slice(0, start) + mark).split("\n").at(-1) ?? "";
  const gap = /^\[\^[^\]]+\]:/.test(last) ? "\n" : "\n\n";
  const note = `${gap}${mark}: ${words}`;
  view.dispatch({
    changes: [
      { from: start, to, insert: mark + (rest ? "" : note) },
      ...(rest ? [{ from: kept, to: doc.length, insert: `${note}\n` }] : []),
    ],
    userEvent: "input.complete",
  });
  const end = rest
    ? view.state.doc.length - 1
    : start + mark.length + note.length;
  view.dispatch({ selection: { anchor: end }, scrollIntoView: true });
  view.focus();
  return true;
}
