/** Commands that change or select text in the Markdown editor. */
import {
  EditorSelection,
  type EditorState,
  type SelectionRange,
  type Text,
} from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { blockAtLine } from "@/features/editor/extensions/block-move";
import {
  fenceBlocksOf,
  findFenceBlocks,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import { frontmatterEnd } from "@/features/editor/extensions/live-preview-decorations";
import {
  changeWords,
  isInKeptPart,
  keptParts,
  LETTERS_COUNT,
  NOT_WORDS,
} from "@/features/editor/kept-parts";
import {
  type FixedLine,
  indentListItems,
  type LineEdit,
} from "@/features/editor/list-indent";
import { selectedLinesOf } from "@/features/editor/selected-lines";
import { tableCells } from "../../../shared/table-edit";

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

const QUOTE = /^\s*>/;
/** Signs before the words of a line: quotes, headings, items, boxes, footnotes. */
const MARKS =
  /^\s*(?:>\s?)*(?:#{1,6}(?:\s+|$)|(?:[-*+]|\d+[.)])(?:\s+|$)(?:\[[ xX]\](?:\s+|$))?|\[\^[^\]\s]+\]:\s*|\[![\w-]+\][+-]?\s*)?/;
/** Lines that start another part: list items and the texts of footnotes. */
const ITEM = /^\s*(?:>\s?)*(?:(?:[-*+]|\d+[.)])(?:\s|$)|\[\^[^\]\s]+\]:)/;
/** Headings, titles of callouts, table rows, dividers and the ends of code. */
const ALONE =
  /^\s*(?:>\s?)*(?:#{1,6}(?:\s|$)|\[![\w-]+\]|\||`{3}|~{3}|\$\$|(?:[-*_][ \t]*){3,}$)/;

/** The words around a position: a paragraph, an item, a heading or a cell. */
function proseAt(state: EditorState, position: number): Span {
  const { doc } = state;
  const line = doc.lineAt(position);
  const fences = fenceBlocksOf(state);
  const alone = ({ text, from }: typeof line) =>
    ALONE.test(text) || isPosInFence(doc, from, fences);
  let first = line;
  let last = line;
  if (!alone(line)) {
    const goesOn = (above: typeof line, below: typeof line) =>
      above.text.trim() !== "" &&
      below.text.trim() !== "" &&
      !alone(above) &&
      !alone(below) &&
      !ITEM.test(below.text) &&
      QUOTE.test(above.text) === QUOTE.test(below.text);
    while (first.number > 1 && goesOn(doc.line(first.number - 1), first))
      first = doc.line(first.number - 1);
    while (last.number < doc.lines && goesOn(last, doc.line(last.number + 1)))
      last = doc.line(last.number + 1);
  } else if (/^\s*\|/.test(line.text)) {
    const cells = tableCells(line.text);
    const cell =
      cells.filter(({ at }) => line.from + at <= position).at(-1) ?? cells[0];
    if (cell) {
      const from = line.from + cell.at;
      return { from, to: from + cell.raw.length };
    }
  }
  const marks = isPosInFence(doc, first.from, fences)
    ? 0
    : (MARKS.exec(first.text)?.[0].length ?? 0);
  const from = first.from + marks;
  // Links lead to the name of a paragraph at its end, so it stays.
  const name = /[ \t]+\^[\w-]+$/.exec(state.sliceDoc(from, last.to))?.[0];
  return { from, to: last.to - (name?.length ?? 0) };
}

const FORMAT = String.raw`(?:\*{1,3}|_{1,3}|~~|==)`;
/** Marks of formats that close right after a sentence. */
const CLOSING = new RegExp(
  String.raw`(?<=[.!?…。！？]["'”’)]*)${FORMAT}(?=\s|$)`,
  "g",
);
const OPENS = new RegExp(`^${FORMAT}(?=\\S)`);
const CLOSES = new RegExp(`(?<=\\S)${FORMAT}$`);

/** The sentences of the paragraph, item or cell around a position. */
export function sentencesAt(state: EditorState, position: number): Span[] {
  const { from, to } = proseAt(state, position);
  let text = state.sliceDoc(from, to);
  // A full stop in code, a formula or an address ends no sentence. A footnote
  // right after a sentence belongs to it, as a bracket does.
  for (const part of keptParts(state, from, to, LETTERS_COUNT)) {
    const own = state.sliceDoc(part.from, part.to);
    text =
      text.slice(0, part.from - from) +
      (own.startsWith("[^") ? ")" : "x").repeat(own.length) +
      text.slice(part.to - from);
  }
  text = text
    // A line break ends no sentence, but counts as one letter like a space.
    .replace(/\n/g, " ")
    .replace(CLOSING, (marks) => ")".repeat(marks.length));
  return [
    ...new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(text),
  ].map(({ index, segment }) => {
    const start = from + index;
    const end = start + segment.trimEnd().length;
    // A format that goes on in another sentence keeps its mark.
    const words = state.sliceDoc(start, end);
    const opens = OPENS.exec(words)?.[0] ?? "";
    const closes = CLOSES.exec(words)?.[0] ?? "";
    return {
      from:
        start + (words.slice(opens.length).includes(opens) ? 0 : opens.length),
      to:
        end -
        (words.slice(0, -closes.length || undefined).includes(closes)
          ? 0
          : closes.length),
    };
  });
}

/** The sentence at a position. Right after one, and before the first, too. */
export function sentenceOf(
  state: EditorState,
  position: number,
): Span | undefined {
  const all = sentencesAt(state, position);
  return (
    all.find(({ from, to }) => position >= from && position <= to) ??
    all.filter(({ from }) => from <= position).at(-1) ??
    all[0]
  );
}

export function moveBySentence(direction: 1 | -1, extend = false) {
  return (view: EditorView): boolean => {
    const { state } = view;
    const { doc } = state;
    const { anchor, head } = state.selection.main;
    let goal: number | undefined;
    if (direction > 0) {
      goal = sentencesAt(state, head).find(({ to }) => to > head)?.to;
      if (goal === undefined) {
        // On to the next paragraph with text.
        let line = doc.lineAt(proseAt(state, head).to).number + 1;
        while (line <= doc.lines && !doc.line(line).text.trim()) line += 1;
        if (line <= doc.lines) goal = proseAt(state, doc.line(line).from).from;
      }
    } else {
      goal = sentencesAt(state, head)
        .filter(({ from }) => from < head)
        .at(-1)?.from;
      if (goal === undefined) {
        let line = doc.lineAt(proseAt(state, head).from).number - 1;
        while (line > 0 && !doc.line(line).text.trim()) line -= 1;
        if (line > 0) {
          const { from, to } = doc.line(line);
          goal = sentencesAt(state, to).at(-1)?.from ?? from;
        }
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
  // Text right above and a blank line below: that line keeps the two apart, as
  // it does for the last item of a list and the paragraph after it.
  if (end > to + 1 && end < doc.length && start > 0) {
    if (doc.lineAt(start - 1).text.trim()) {
      start -= 1;
      end = to;
    }
  } else if (end === doc.length)
    while (start > 0 && doc.sliceString(start - 1, start) === "\n") start -= 1;
  view.dispatch({
    changes: { from: start, to: end },
    selection: { anchor: start },
    scrollIntoView: true,
    userEvent: "delete.block",
  });
  return true;
}

const CODE_STEP = 2;

/** What each line is, for lines in which a `-` starts no list item. */
function fixedLines(doc: Text): FixedLine[] {
  const fixed = new Array<FixedLine>(doc.lines).fill(null);
  const properties = frontmatterEnd(doc);
  if (properties >= 0)
    fixed.fill("properties", 0, doc.lineAt(properties).number);
  for (const { openLine, closeLine } of findFenceBlocks(doc)) {
    fixed.fill("code", openLine, closeLine ?? doc.lines);
    fixed[openLine - 1] = "open";
    if (closeLine) fixed[closeLine - 1] = "close";
  }
  return fixed;
}

/**
 * Moves lines of code and lists of properties by one step, but never out of
 * their block.
 */
function indentCode(
  lines: string[],
  fixed: FixedLine[],
  chosen: Set<number>,
  less: boolean,
): LineEdit[] | null {
  const code = [...chosen].filter(
    (line) =>
      fixed[line] === "code" ||
      (fixed[line] === "properties" && /^\s*-\s/.test(lines[line])),
  );
  if (!code.length) return null;
  return code.flatMap((line) => {
    const text = lines[line];
    if (!less) {
      // An empty line takes the step only when the cursor is in it.
      if (!text.trim() && chosen.size > 1) return [];
      return { line, from: 0, to: 0, insert: " ".repeat(CODE_STEP) };
    }
    const fence = lines[fixed.lastIndexOf("open", line)] ?? "";
    const edge = /^\s*/.exec(fence)?.[0].length ?? 0;
    const step = /^(?:\t| {1,2})/.exec(text.slice(edge))?.[0].length ?? 0;
    const inside = !text.slice(0, edge).trim();
    return step && inside
      ? { line, from: edge, to: edge + step, insert: "" }
      : [];
  });
}

/**
 * Tab moves list items and code in and out. Other text stays as it is, since
 * four spaces before it would make it code. With only such text, Tab goes on
 * to the next control, so that the keyboard can leave the editor.
 */
export const indentLines = (less: boolean) => (view: EditorView) => {
  const { state } = view;
  if (state.readOnly) return false;
  const { doc } = state;
  const chosen = new Set<number>();
  for (const range of state.selection.ranges) {
    const { first, last } = selectedLinesOf(state, range);
    for (let line = first.number; line <= last.number; line += 1)
      chosen.add(line - 1);
  }
  const lines = doc.toString().split("\n");
  const fixed = fixedLines(doc);
  const edits =
    indentListItems(lines, fixed, chosen, less) ??
    indentCode(lines, fixed, chosen, less);
  if (!edits) return false;
  if (!edits.length) return true;
  const changes = state.changes(
    edits.map(({ line, from, to, insert }) => {
      const start = doc.line(line + 1).from;
      return { from: start + from, to: start + to, insert };
    }),
  );
  view.dispatch({
    changes,
    selection: state.selection.map(changes, 1),
    scrollIntoView: true,
    userEvent: "input.indent",
  });
  return true;
};
