/** Commands that change or select text in the Markdown editor. */
import { indentLess, indentMore } from "@codemirror/commands";
import {
  EditorSelection,
  type EditorState,
  type SelectionRange,
} from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { blockAtLine } from "@/features/editor/extensions/block-move";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import {
  changeWords,
  isInKeptPart,
  LETTERS_COUNT,
  NOT_WORDS,
} from "@/features/editor/kept-parts";
import { selectedLinesOf } from "@/features/editor/selected-lines";

/** The words a command works on: the selection, or the word at the cursor. */
function target(state: EditorState, range: SelectionRange): SelectionRange {
  return range.empty ? (state.wordAt(range.head) ?? range) : range;
}

function replaceRanges(
  view: EditorView,
  pick: (state: EditorState, range: SelectionRange) => SelectionRange,
  change: (state: EditorState, range: Span) => string,
): boolean {
  const { state } = view;
  if (state.readOnly) return false;
  const changes = state.changeByRange((range) => {
    const { from, to } = pick(state, range);
    const insert = change(state, { from, to });
    return {
      changes: { from, to, insert },
      range: range.empty
        ? EditorSelection.cursor(Math.min(range.head, from + insert.length))
        : EditorSelection.range(from, from + insert.length),
    };
  });
  if (!changes.changes.empty)
    view.dispatch(changes, { userEvent: "input.format", scrollIntoView: true });
  return true;
}

/** Text without the marks of formats and links. Words stay as they are. */
export function plainWords(text: string): string {
  let now = text;
  for (;;) {
    const next = now
      .replace(/!?\[([^\]\n]*)\]\([^()\n]*(?:\([^()\n]*\))?[^()\n]*\)/g, "$1")
      .replace(/\[\[([^[\]\n]+)\]\]/g, (_all, inner: string) => {
        const [link, label] = inner.split("|");
        return label ?? link;
      })
      .replace(/(\*\*|__|~~|==)(?=\S)([^\n]*?\S)\1/g, "$2")
      .replace(/(?<![\d*])\*(?=\S)([^*\n]*?\S)\*(?!\*)/gu, "$1")
      .replace(
        /(?<![\p{L}\p{N}_])_(?=\S)([^_\n]*?\S)_(?![\p{L}\p{N}_])/gu,
        "$1",
      )
      .replace(/(`+)(?!`)([^`\n]+)\1(?!`)/g, "$2")
      .replace(
        /<\/?(?:u|b|i|em|strong|mark|sub|sup|kbd|s|del|ins|small)>/gi,
        "",
      );
    if (next === now) return now;
    now = next;
  }
}

export function clearFormatting(view: EditorView): boolean {
  return replaceRanges(
    view,
    (state, range) =>
      range.empty
        ? EditorSelection.range(
            state.doc.lineAt(range.head).from,
            state.doc.lineAt(range.head).to,
          )
        : range,
    (state, range) =>
      changeWords(state, range, NOT_WORDS, (text) =>
        plainWords(text)
          .split("\n")
          .map((line) => line.replace(/^(\s*)(?:#{1,6}\s+|>\s?)/, "$1"))
          .join("\n"),
      ),
  );
}

export type LetterCase = "upper" | "lower" | "title" | "sentence";
/** Words that stay small inside an English title. */
const SMALL =
  /^(?:a|an|and|as|at|but|by|en|for|if|in|of|on|or|the|to|via|vs?\.?)$/i;

export function inCase(text: string, kind: LetterCase): string {
  if (kind === "upper") return text.toLocaleUpperCase();
  const lower = text.toLocaleLowerCase();
  if (kind === "lower") return lower;
  if (kind === "sentence")
    return lower.replace(
      /(^|[.!?]\s+|\n\s*)([^\p{L}\n]*)(\p{L})/gu,
      (_all, before: string, signs: string, letter: string) =>
        before + signs + letter.toLocaleUpperCase(),
    );
  const words = [...lower.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu)];
  return words.reduceRight((line, match, index) => {
    const [word] = match;
    const inner = index > 0 && index < words.length - 1;
    if (inner && SMALL.test(word)) return line;
    return (
      line.slice(0, match.index) +
      word[0].toLocaleUpperCase() +
      line.slice(match.index + 1)
    );
  }, lower);
}

/** Changes letters, but not in code and addresses among the words. */
const changeLetters = (view: EditorView, change: (text: string) => string) =>
  replaceRanges(view, target, (state, range) =>
    isInKeptPart(state, range, LETTERS_COUNT)
      ? change(state.sliceDoc(range.from, range.to))
      : changeWords(state, range, LETTERS_COUNT, change),
  );

export const changeCase = (kind: LetterCase) => (view: EditorView) =>
  changeLetters(view, (text) => inCase(text, kind));

/** Goes through the three common cases, one for each press. */
export function cycleCase(view: EditorView): boolean {
  return changeLetters(view, (text) =>
    text === inCase(text, "upper") && text !== inCase(text, "lower")
      ? inCase(text, "lower")
      : text === inCase(text, "lower")
        ? inCase(text, "title")
        : inCase(text, "upper"),
  );
}

export interface Span {
  from: number;
  to: number;
}

/** The lines around a position without a blank line between them. */
function paragraphAt(state: EditorState, position: number): Span {
  const { doc } = state;
  let first = doc.lineAt(position);
  let last = first;
  if (!first.text.trim()) return first;
  while (first.number > 1 && doc.line(first.number - 1).text.trim())
    first = doc.line(first.number - 1);
  while (last.number < doc.lines && doc.line(last.number + 1).text.trim())
    last = doc.line(last.number + 1);
  return { from: first.from, to: last.to };
}

/** The sentences of the paragraph around a position. */
export function sentencesAt(state: EditorState, position: number): Span[] {
  const { from, to } = paragraphAt(state, position);
  // A line break ends no sentence, but counts as one letter like a space.
  const text = state.sliceDoc(from, to).replace(/\n/g, " ");
  return [
    ...new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(text),
  ].map(({ index, segment }) => ({
    from: from + index,
    to: from + index + segment.trimEnd().length,
  }));
}

function sentenceOf(state: EditorState, position: number): Span | undefined {
  const all = sentencesAt(state, position);
  return (
    all.find(({ from, to }) => position >= from && position <= to) ??
    all.filter(({ from }) => from <= position).at(-1)
  );
}

export function moveBySentence(direction: 1 | -1, extend = false) {
  return (view: EditorView): boolean => {
    const { state } = view;
    const { anchor, head } = state.selection.main;
    let goal: number | undefined;
    if (direction > 0) {
      goal = sentencesAt(state, head).find(({ to }) => to > head)?.to;
      if (goal === undefined) {
        // On to the next paragraph with text.
        let line = state.doc.lineAt(paragraphAt(state, head).to).number + 1;
        while (line <= state.doc.lines && !state.doc.line(line).text.trim())
          line += 1;
        if (line <= state.doc.lines) goal = state.doc.line(line).from;
      }
    } else {
      goal = sentencesAt(state, head)
        .filter(({ from }) => from < head)
        .at(-1)?.from;
      if (goal === undefined) {
        let line = state.doc.lineAt(paragraphAt(state, head).from).number - 1;
        while (line > 0 && !state.doc.line(line).text.trim()) line -= 1;
        if (line > 0)
          goal = sentencesAt(state, state.doc.line(line).to).at(-1)?.from;
      }
    }
    view.dispatch({
      selection: EditorSelection.range(
        extend ? anchor : (goal ?? head),
        goal ?? head,
      ),
      scrollIntoView: true,
      userEvent: "select",
    });
    return true;
  };
}

export function deleteSentence(view: EditorView): boolean {
  const { state } = view;
  if (state.readOnly) return false;
  const sentence = sentenceOf(state, state.selection.main.head);
  if (!sentence || sentence.from === sentence.to) return false;
  const line = state.doc.lineAt(sentence.to);
  const space = /^\s*/.exec(state.sliceDoc(sentence.to, line.to))?.[0].length;
  view.dispatch({
    changes: { from: sentence.from, to: sentence.to + (space ?? 0) },
    selection: { anchor: sentence.from },
    scrollIntoView: true,
    userEvent: "delete.sentence",
  });
  return true;
}

/** Selects more with each press: sentence, block, whole note. */
export function growSelection(view: EditorView): boolean {
  const { state } = view;
  const { from, to, head } = state.selection.main;
  const block = blockAtLine(state, state.doc.lineAt(from).number);
  const steps = [
    sentenceOf(state, head),
    block?.siblings[block.index],
    paragraphAt(state, from),
    { from: 0, to: state.doc.length },
  ];
  const next = steps
    .filter(
      (step): step is Span =>
        step !== undefined &&
        step.from <= from &&
        step.to >= to &&
        step.to - step.from > to - from,
    )
    .sort((a, b) => a.to - a.from - (b.to - b.from))[0];
  if (!next) return false;
  view.dispatch({
    selection: { anchor: next.from, head: next.to },
    userEvent: "select",
  });
  return true;
}

/** The block with the cursor, or the lines of the selection. */
export function currentBlock(state: EditorState): Span {
  const { from, to } = state.selection.main;
  const block = blockAtLine(state, state.doc.lineAt(from).number);
  const span = block?.siblings[block.index];
  if (span && span.from <= from && span.to >= to) return span;
  const { first, last } = selectedLinesOf(state, state.selection.main);
  return { from: first.from, to: last.to };
}

export function duplicateBlock(view: EditorView): boolean {
  const { state } = view;
  if (state.readOnly) return false;
  const { from, to } = currentBlock(state);
  const text = state.sliceDoc(from, to);
  const block = blockAtLine(state, state.doc.lineAt(from).number);
  // Paragraphs need a blank line between them, and list items do not.
  const gap = block?.list ? "\n" : "\n\n";
  view.dispatch({
    changes: { from: to, insert: gap + text },
    selection: {
      anchor: state.selection.main.head - from + to + gap.length,
    },
    scrollIntoView: true,
    userEvent: "input.copyline",
  });
  return true;
}

export function deleteBlock(view: EditorView): boolean {
  const { state } = view;
  if (state.readOnly) return false;
  const { from, to } = currentBlock(state);
  const { doc } = state;
  // The blank lines below go too, or else the ones above.
  let end = to;
  while (end < doc.length && /\n/.test(doc.sliceString(end, end + 1))) end += 1;
  let start = from;
  if (end === doc.length)
    while (start > 0 && doc.sliceString(start - 1, start) === "\n") start -= 1;
  view.dispatch({
    changes: { from: start, to: end },
    selection: { anchor: start },
    scrollIntoView: true,
    userEvent: "delete.block",
  });
  return true;
}

const LIST_LINE = /^\s*(?:[-*+]|\d+[.)])\s/;

/**
 * Tab moves list items and code in and out. In plain text it goes on to the
 * next control, so that the keyboard can leave the editor.
 */
export const indentLines = (less: boolean) => (view: EditorView) => {
  const { state } = view;
  if (state.readOnly) return false;
  const { from, to } = state.selection.main;
  const line = state.doc.lineAt(from);
  const code = isPosInFence(state.doc, from, fenceBlocksOf(state));
  const several = state.doc.lineAt(to).number > line.number;
  if (!code && !several && !LIST_LINE.test(line.text)) return false;
  if (!code && !several && !less && line.number > 1) {
    // An item can only go inside the item above it.
    const above = state.doc.line(line.number - 1).text;
    const depth = (text: string) => /^\s*/.exec(text)?.[0].length ?? 0;
    if (LIST_LINE.test(above) && depth(line.text) > depth(above)) return true;
  }
  return less ? indentLess(view) : indentMore(view);
};
