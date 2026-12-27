import { syntaxTree } from "@codemirror/language";
import {
  EditorSelection,
  type EditorState,
  type SelectionRange,
} from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { focusTableCell } from "@/features/editor/extensions/tables";
import { drawnBoards } from "@/features/editor/extensions/task-boards";
import { selectedLinesOf } from "@/features/editor/selected-lines";

export type MarkdownFormat =
  | "bold"
  | "italic"
  | "heading"
  | "link"
  | "list"
  | "task"
  | "quote"
  | "code"
  | "strike"
  | "highlight";

/** Whether a mark stands alone, so `*` is not half of `**`. */
function hasMark(text: string, mark: string, end: "start" | "end") {
  const character = mark[0];
  const run =
    end === "start"
      ? text.length - trimStart(text, character).length
      : text.length - trimEnd(text, character).length;
  // Three asterisks are bold and italic at once.
  return mark === "*" ? run === 1 || run === 3 : run >= mark.length;
}
const trimStart = (text: string, character: string) => {
  let at = 0;
  while (text[at] === character) at += 1;
  return text.slice(at);
};
const trimEnd = (text: string, character: string) => {
  let at = text.length;
  while (text[at - 1] === character) at -= 1;
  return text.slice(0, at);
};

const MARK_NODES: Record<string, string> = {
  "*": "Emphasis",
  "**": "StrongEmphasis",
  "~~": "Strikethrough",
  "`": "InlineCode",
};

/** The marks of a format that holds the selection and nothing else. */
function ownMarks(
  state: EditorState,
  { from, to }: SelectionRange,
  mark: string,
) {
  if (from === to) return null;
  let node: ReturnType<typeof syntaxTree>["topNode"] | null = syntaxTree(
    state,
  ).resolveInner(from, 1);
  for (; node; node = node.parent) {
    if (node.name !== MARK_NODES[mark] || node.to < to) continue;
    const around =
      state.sliceDoc(node.from, from) + state.sliceDoc(to, node.to);
    // Other formats can stand between these marks and the text.
    if (!/^[*_~`]+$/.test(around)) continue;
    const { firstChild: first, lastChild: last } = node;
    if (first && last && first.to <= from && last.from >= to)
      return [first, last].map((end) => ({ from: end.from, to: end.to }));
  }
  return null;
}

/** Whether other bold or italic text ends or starts right at the selection. */
function touchesEmphasis(
  state: EditorState,
  { from, to }: SelectionRange,
): boolean {
  const at = (pos: number, side: -1 | 1) => {
    let node: ReturnType<typeof syntaxTree>["topNode"] | null = syntaxTree(
      state,
    ).resolveInner(pos, side);
    for (; node; node = node.parent)
      if (
        node.name.endsWith("Emphasis") &&
        (side < 0 ? node.to : node.from) === pos
      )
        return true;
    return false;
  };
  return at(from, -1) || at(to, 1);
}

interface RangeChange {
  changes: { from: number; to: number; insert?: string }[];
  range: SelectionRange;
}

/** Takes a mark away from a selection. Null when it has none. */
function withoutMark(
  state: EditorState,
  range: SelectionRange,
  mark: string,
): RangeChange | null {
  const { doc } = state;
  const { from, to } = range;
  const size = mark.length;
  const own = ownMarks(state, range, mark);
  if (own) {
    const before = own[0].to - own[0].from;
    return {
      changes: own,
      range: EditorSelection.range(from - before, to - before),
    };
  }
  const before = doc.sliceString(doc.lineAt(from).from, from);
  const after = doc.sliceString(to, doc.lineAt(to).to);
  if (
    !touchesEmphasis(state, range) &&
    hasMark(before, mark, "end") &&
    hasMark(after, mark, "start")
  )
    return {
      changes: [
        { from: from - size, to: from },
        { from: to, to: to + size },
      ],
      range: EditorSelection.range(from - size, to - size),
    };
  const selected = doc.sliceString(from, to);
  return selected.length > size * 2 &&
    hasMark(selected, mark, "start") &&
    hasMark(selected, mark, "end")
    ? {
        changes: [
          { from, to: from + size },
          { from: to - size, to },
        ],
        range: EditorSelection.range(from, to - size * 2),
      }
    : null;
}

/** Wraps the selections in a mark, or takes it away when all of them have it. */
function toggleMark(view: EditorView, mark: string, placeholder: string) {
  const { state } = view;
  const all = state.selection.ranges.every((range) =>
    withoutMark(state, range, mark),
  );
  changeRanges(view, (range) => {
    const without = withoutMark(state, range, mark);
    if (without) return all ? without : { changes: [], range };
    const { from, to } = range;
    const line = state.doc.lineAt(from);
    // Asterisks next to other asterisks would read as one longer mark.
    const inWord =
      /[\p{L}\p{N}_]$/u.test(state.sliceDoc(line.from, from)) ||
      /^[\p{L}\p{N}_]/u.test(state.sliceDoc(to, state.doc.lineAt(to).to));
    const wrap =
      touchesEmphasis(state, range) && !inWord && from !== to
        ? mark.replaceAll("*", "_")
        : mark;
    return wrapped(range, wrap, wrap, placeholder);
  });
}

function changeRanges(
  view: EditorView,
  change: (range: SelectionRange) => RangeChange,
) {
  view.dispatch(view.state.changeByRange(change), {
    scrollIntoView: true,
    userEvent: "input.format",
  });
}

/** Puts text around a selection, or around other words when it is empty. */
function wrapped(
  { from, to }: SelectionRange,
  before: string,
  after: string,
  placeholder: string,
): RangeChange {
  const start = from + before.length;
  const words = from === to ? placeholder : "";
  return {
    changes: [
      { from, to: from, insert: before + words },
      { from: to, to, insert: after },
    ],
    range: EditorSelection.range(start, start + (words.length || to - from)),
  };
}

/** The lines of all selections, each one once. */
function selectedLines(state: EditorState) {
  const { doc, selection } = state;
  const numbers = new Set<number>();
  for (const range of selection.ranges) {
    const { first, last } = selectedLinesOf(state, range);
    for (let number = first.number; number <= last.number; number += 1)
      numbers.add(number);
  }
  return [...numbers].map((number) => {
    const line = doc.line(number);
    return {
      from: line.from,
      to: line.to,
      text: line.text,
      board: holdsBoard(state, line.from, line.to),
    };
  });
}

function prefixLines(view: EditorView, prefix: string, placeholder: string) {
  const { state } = view;
  const lines = selectedLines(state);
  const empty = lines.every(({ text }) => !text) && lines.length === 1;
  const changes = state.changes(
    lines.map(({ from }) => ({
      from,
      insert: prefix + (empty ? placeholder : ""),
    })),
  );
  const [first] = lines;
  view.dispatch({
    changes,
    selection:
      state.selection.ranges.length > 1
        ? state.selection.map(changes, 1)
        : {
            anchor: first.from + prefix.length,
            head: changes.mapPos(lines[lines.length - 1].to, 1),
          },
    scrollIntoView: true,
  });
}

/** Whether a range holds any part of a drawn task board. */
const holdsBoard = (state: EditorState, from: number, to: number) =>
  drawnBoards(state).some((board) => from < board.to && to > board.from);

/** Writes a line mark beside a drawn board, on a line of its own. */
function markBesideBoard(view: EditorView, mark: string): boolean {
  const { from, to } = view.state.selection.main;
  if (view.state.selection.ranges.length > 1) return false;
  const beside = drawnBoards(view.state).some(
    (board) => from === to && (from === board.from || from === board.to),
  );
  if (!beside) return false;
  view.dispatch({
    changes: { from, insert: mark },
    selection: { anchor: from + mark.length },
    scrollIntoView: true,
    userEvent: "input.format",
  });
  return true;
}

export function applyMarkdownFormat(view: EditorView, format: MarkdownFormat) {
  const { state } = view;
  const { ranges } = state.selection;
  if (format === "heading") prefixLines(view, "## ", "Heading");
  else if (format === "list") prefixLines(view, "- ", "List item");
  else if (format === "task") prefixLines(view, "- [ ] ", "Task");
  else if (format === "quote") prefixLines(view, "> ", "Quote");
  // Marks around a board would turn it back into Markdown.
  else if (ranges.some(({ from, to }) => holdsBoard(state, from, to)))
    return true;
  else if (format === "bold") toggleMark(view, "**", "bold text");
  else if (format === "italic") toggleMark(view, "*", "italic text");
  else if (format === "strike") toggleMark(view, "~~", "struck text");
  else if (format === "highlight") toggleMark(view, "==", "highlighted text");
  else if (format === "link")
    changeRanges(view, (range) =>
      wrapped(range, "[", "](https://)", "link text"),
    );
  else if (
    ranges.some(({ from, to }) => state.sliceDoc(from, to).includes("\n"))
  )
    changeRanges(view, (range) => wrapped(range, "```\n", "\n```", "code"));
  else toggleMark(view, "`", "code");
  view.focus();
  return true;
}

export type LineKind =
  | "text"
  | "heading1"
  | "heading2"
  | "heading3"
  | "list"
  | "ordered"
  | "task"
  | "quote";

const LINE_MARK =
  /^(\s*)(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?/;

/** Turns the selected lines into another kind, replacing the old mark. */
export function turnLinesInto(view: EditorView, kind: LineKind) {
  const { state } = view;
  const markOf = (count: number) =>
    ({
      text: "",
      heading1: "# ",
      heading2: "## ",
      heading3: "### ",
      list: "- ",
      ordered: `${count}. `,
      task: "- [ ] ",
      quote: "> ",
    })[kind];
  if (markBesideBoard(view, markOf(1))) return;
  let count = 0;
  const lines = selectedLines(state);
  const changes = state.changes(
    lines.flatMap(({ text, from, board }) => {
      if (board || (!text.trim() && lines.length > 1)) return [];
      const [mark = "", indent = ""] = LINE_MARK.exec(text) ?? [];
      count += 1;
      const insert = `${kind.startsWith("heading") ? "" : indent}${markOf(count)}`;
      return { from, to: from + mark.length, insert };
    }),
  );
  view.dispatch({
    changes,
    selection:
      state.selection.ranges.length > 1
        ? state.selection.map(changes, 1)
        : { anchor: changes.mapPos(lines[lines.length - 1].to, 1) },
    userEvent: "input.format",
  });
  view.focus();
}

export const KIND_MARK: Record<Exclude<LineKind, "text">, RegExp> = {
  heading1: /^\s*#\s/,
  heading2: /^\s*##\s/,
  heading3: /^\s*###\s/,
  list: /^\s*[-*+]\s+(?!\[[ xX]\]\s)/,
  ordered: /^\s*\d+[.)]\s/,
  task: /^\s*[-*+]\s+\[[ xX]\]\s/,
  quote: /^\s*>/,
};

/** Turns lines into a kind, or back into text when they already are. */
export function toggleLines(
  view: EditorView,
  kind: Exclude<LineKind, "text">,
): boolean {
  if (view.state.readOnly) return false;
  const lines = selectedLines(view.state)
    .filter(({ text, board }) => !board && text.trim())
    .map(({ text }) => text);
  const already =
    lines.length > 0 && lines.every((line) => KIND_MARK[kind].test(line));
  turnLinesInto(view, already ? "text" : kind);
  return true;
}

const TABLE = "| Column | Column |\n| --- | --- |\n|  |  |";

/** Adds an empty table below the cursor's line and selects its first title. */
export function insertTable(view: EditorView) {
  const { state } = view;
  const { head } = state.selection.main;
  const board = drawnBoards(state).find(
    ({ from, to }) => head >= from && head <= to,
  );
  const line = state.doc.lineAt(board?.to ?? head);
  const blank = !line.text.trim();
  const above = line.number > 1 ? state.doc.line(line.number - 1).text : "";
  const below =
    line.number < state.doc.lines ? state.doc.line(line.number + 1).text : "";
  // Text right above or below would become part of the table.
  const before = blank ? (above.trim() ? "\n" : "") : "\n\n";
  const from = blank ? line.from : line.to;
  const start = from + before.length;
  // The cursor waits below the table while its cells are edited.
  const last = line.to === state.doc.length;
  const insert = `${before}${TABLE}${last || below.trim() ? "\n" : ""}`;
  view.dispatch({
    changes: { from, to: line.to, insert },
    selection: { anchor: start + TABLE.length + 1 },
    scrollIntoView: true,
    userEvent: "input.format",
  });
  focusTableCell(view, start, 0, 0, true);
}

interface FormattingShortcut {
  id: string;
  /** CodeMirror key name. `Mod` is Command on macOS and Ctrl elsewhere. */
  key: string;
  label: string;
  /** Ends in false to leave the key to the rest of the app. */
  run: (view: EditorView) => boolean;
}

const format = (id: MarkdownFormat) => (view: EditorView) =>
  !view.state.readOnly && applyMarkdownFormat(view, id);
const lines = (kind: Exclude<LineKind, "text">) => (view: EditorView) =>
  toggleLines(view, kind);

/** Shortcuts that work while writing. Settings, Hotkeys lists them. */
export const FORMATTING_SHORTCUTS: readonly FormattingShortcut[] = [
  { id: "edit-bold", key: "Mod-b", label: "Bold", run: format("bold") },
  { id: "edit-italic", key: "Mod-i", label: "Italic", run: format("italic") },
  {
    id: "edit-strike",
    key: "Mod-Shift-x",
    label: "Strikethrough",
    run: format("strike"),
  },
  { id: "edit-code", key: "Mod-e", label: "Code", run: format("code") },
  {
    id: "edit-highlight",
    key: "Mod-Shift-h",
    label: "Highlight",
    run: format("highlight"),
  },
  {
    id: "edit-link",
    key: "Mod-k",
    label: "Link the selected text",
    // Without a selection the key opens the command palette.
    run: (view) => !view.state.selection.main.empty && format("link")(view),
  },
  {
    id: "edit-heading-1",
    key: "Mod-1",
    label: "Heading 1",
    run: lines("heading1"),
  },
  {
    id: "edit-heading-2",
    key: "Mod-2",
    label: "Heading 2",
    run: lines("heading2"),
  },
  {
    id: "edit-heading-3",
    key: "Mod-3",
    label: "Heading 3",
    run: lines("heading3"),
  },
  {
    id: "edit-numbers",
    key: "Mod-Shift-7",
    label: "Numbered list",
    run: lines("ordered"),
  },
  {
    id: "edit-bullets",
    key: "Mod-Shift-8",
    label: "Bullet list",
    run: lines("list"),
  },
  { id: "edit-task", key: "Mod-Shift-9", label: "Task", run: lines("task") },
  { id: "edit-quote", key: "Mod-Shift-.", label: "Quote", run: lines("quote") },
];

export const PASTE_PLAIN_KEY = "Mod-Shift-v";
