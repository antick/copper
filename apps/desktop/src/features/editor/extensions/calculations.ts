import {
  EditorState,
  type Extension,
  StateField,
  type Text,
  Transaction,
} from "@codemirror/state";
import { calcBlocks } from "@/features/editor/extensions/calc-blocks";
import { type Offer, showOffers } from "@/features/editor/extensions/offers";
import { shouldLimitDecorations } from "@/features/editor/extensions/performance-mode";
import { findCalculations } from "../../../../shared/calculate";

interface Sum {
  from: number;
  to: number;
  written: string;
  answer: string;
}

const sumsOf = new WeakMap<Text, Sum[]>();

function sums(doc: Text): Sum[] {
  const known = sumsOf.get(doc);
  if (known) return known;
  const found = findCalculations([...doc.iterLines()]).map((sum) => {
    const start = doc.line(sum.line + 1).from;
    return { ...sum, from: start + sum.from, to: start + sum.to };
  });
  sumsOf.set(doc, found);
  return found;
}

/** Answers in the note that came from their sum, by position. */
interface Answers {
  own: readonly { from: number; to: number }[];
}

const correct = (doc: Text) =>
  sums(doc).filter(({ written, answer }) => written && written === answer);

const answers = StateField.define<Answers>({
  create: (state) => ({
    own: shouldLimitDecorations(state) ? [] : correct(state.doc),
  }),
  update(value, transaction) {
    if (!transaction.docChanged) return value;
    if (shouldLimitDecorations(transaction.state)) return { own: [] };
    // A sum that is half typed has no answer yet, but the old one is still
    // Copper's and changes once the sum is complete.
    const waiting = value.own.flatMap(({ from, to }) =>
      transaction.changes.touchesRange(from, to)
        ? []
        : [
            {
              from: transaction.changes.mapPos(from, 1),
              to: transaction.changes.mapPos(to, -1),
            },
          ],
    );
    const own = correct(transaction.newDoc);
    const starts = new Set(own.map(({ from }) => from));
    return {
      own: [...own, ...waiting.filter(({ from }) => !starts.has(from))],
    };
  },
});

/** Changes answers together with the edit that made them wrong. */
const follow = EditorState.transactionFilter.of((transaction) => {
  if (
    !transaction.docChanged ||
    transaction.isUserEvent("undo") ||
    transaction.isUserEvent("redo") ||
    // The file changed outside the editor.
    transaction.annotation(Transaction.addToHistory) === false
  )
    return transaction;
  const own = transaction.startState.field(answers, false)?.own;
  if (!own?.length) return transaction;
  const kept = new Set(
    own
      .filter(({ from, to }) => !transaction.changes.touchesRange(from, to))
      .map(({ from }) => transaction.changes.mapPos(from, 1)),
  );
  const changes = sums(transaction.newDoc)
    .filter(
      ({ from, written, answer }) =>
        written && written !== answer && kept.has(from),
    )
    .map(({ from, to, answer }) => ({ from, to, insert: answer }));
  return changes.length
    ? [transaction, { changes, sequential: true }]
    : transaction;
});

function offerAt(state: EditorState): Offer | null {
  const { main } = state.selection;
  if (!main.empty || shouldLimitDecorations(state)) return null;
  const line = state.doc.lineAt(main.head);
  const before = line.text.slice(0, main.head - line.from);
  if (!/=\s*$/.test(before) || line.text.slice(before.length).trim())
    return null;
  const sum = sums(state.doc).find(
    ({ from, written }) => !written && from >= line.from && from <= line.to,
  );
  return sum
    ? {
        at: main.head,
        insert: `${/\s$/.test(before) ? "" : " "}${sum.answer}`,
        label: `Answer ${sum.answer}`,
      }
    : null;
}

const offered = StateField.define<Offer | null>({
  create: offerAt,
  update: (value, transaction) =>
    transaction.docChanged || transaction.selection
      ? offerAt(transaction.state)
      : value,
});

/** Offers the answer after `=` and keeps added answers right. */
export const calculations: Extension = [
  answers,
  follow,
  offered,
  showOffers(offered),
  calcBlocks,
];
