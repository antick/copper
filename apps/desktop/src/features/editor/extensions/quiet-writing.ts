import {
  type EditorState,
  type Extension,
  RangeSetBuilder,
  EditorState as State,
  StateField,
} from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";

export type QuietDim = "sentence" | "paragraph" | "off";

/** Text fades more the further it is from the line being written. */
const FADES = [2, 5, 9, 14];
const dimText = Array.from({ length: FADES.length + 1 }, (_, step) =>
  Decoration.mark({ class: `cm-copper-dim cm-copper-dim-${step}` }),
);
const fadeAt = (lines: number) => {
  const step = FADES.findIndex((most) => lines <= most);
  return dimText[step < 0 ? FADES.length : step];
};

/** The sentence around a column of a line, by the text's own language. */
export function sentenceAt(
  text: string,
  column: number,
): { from: number; to: number } {
  const segments = [
    ...new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(text),
  ];
  const before = segments.filter(({ index }) => index <= column);
  // At the end of a sentence the cursor still belongs to it.
  const found =
    before
      .filter(
        ({ index, segment }) => column <= index + segment.trimEnd().length,
      )
      .at(-1) ?? before.at(-1);
  return found
    ? { from: found.index, to: found.index + found.segment.length }
    : { from: 0, to: text.length };
}

/** Lines of the paragraph or list item around the cursor. */
function activeLines(state: EditorState): { first: number; last: number } {
  const { doc, selection } = state;
  let first = doc.lineAt(selection.main.from).number;
  let last = doc.lineAt(selection.main.to).number;
  const block = /^\s*(?:$|[-*+]\s|\d+[.)]\s|#{1,6}\s|>|```|~~~|\|)/;
  while (
    first > 1 &&
    !block.test(doc.line(first).text) &&
    doc.line(first - 1).text.trim() &&
    !/^\s*(?:#{1,6}\s|```|~~~|\|)/.test(doc.line(first - 1).text)
  )
    first -= 1;
  while (
    last < doc.lines &&
    doc.line(last).text.trim() &&
    !block.test(doc.line(last + 1).text)
  )
    last += 1;
  return { first, last };
}

export function dimmed(state: EditorState, dim: QuietDim): DecorationSet {
  if (dim === "off") return Decoration.none;
  const { doc, selection } = state;
  const { first, last } = activeLines(state);
  const builder = new RangeSetBuilder<Decoration>();
  let from = doc.line(first).from;
  let to = doc.line(last).to;
  if (dim === "sentence" && selection.main.empty) {
    const sentence = sentenceAt(
      doc.sliceString(from, to),
      selection.main.head - from,
    );
    to = from + sentence.to;
    from += sentence.from;
  }
  for (let number = 1; number <= doc.lines; number += 1) {
    const line = doc.line(number);
    if (line.to < from || line.from > to) {
      if (line.length)
        builder.add(
          line.from,
          line.to,
          fadeAt(number < first ? first - number : number - last),
        );
      continue;
    }
    if (line.from < from) builder.add(line.from, from, dimText[0]);
    if (line.to > to) builder.add(to, line.to, dimText[0]);
  }
  return builder.finish();
}

/**
 * Fades everything but the text being written and keeps the cursor in the
 * middle of the screen while typing.
 */
export function quietWriting(dim: QuietDim): Extension {
  const field = StateField.define<DecorationSet>({
    create: (state) => dimmed(state, dim),
    update: (value, transaction) =>
      transaction.docChanged || transaction.selection
        ? dimmed(transaction.state, dim)
        : value,
    provide: (self) => EditorView.decorations.from(self),
  });
  return [
    field,
    State.transactionExtender.of((transaction) => {
      // Clicking does not move the page away from under the pointer.
      if (
        !(transaction.docChanged || transaction.selection) ||
        transaction.isUserEvent("select.pointer")
      )
        return null;
      return {
        effects: EditorView.scrollIntoView(transaction.newSelection.main.head, {
          y: "center",
        }),
      };
    }),
    EditorView.editorAttributes.of({ class: "cm-copper-quiet" }),
  ];
}
