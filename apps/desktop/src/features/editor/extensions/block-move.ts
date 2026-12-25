import { ensureSyntaxTree, type syntaxTree } from "@codemirror/language";
import {
  EditorSelection,
  type EditorState,
  type Text,
} from "@codemirror/state";
import type { Command, EditorView, KeyBinding } from "@codemirror/view";
import {
  drawnBoards,
  selectedLines,
} from "@/features/editor/extensions/task-boards";

type SyntaxNode = ReturnType<typeof syntaxTree>["topNode"];

export interface BlockRange {
  from: number;
  to: number;
}

export interface MovableBlock {
  /** Index of the block in `siblings`. */
  index: number;
  /** Blocks that can trade places with it, in document order. */
  siblings: BlockRange[];
  /** Sibling list items whose numbers stay in order after a move. */
  ordered: boolean;
  /** The siblings are items of one list, not blocks of their own. */
  list?: boolean;
}

const HEADING = /^(?:ATXHeading([1-6])|SetextHeading([12]))$/;
const TREE_TIMEOUT_MS = 100;

/** A block at the top level of the note. */
interface TopBlock extends BlockRange {
  /** 1 to 6 for a heading and 0 for anything else. */
  level: number;
  /** A drawn task board, which moves as a whole. */
  board?: boolean;
}

function headingLevel(node: SyntaxNode): number {
  const match = HEADING.exec(node.name);
  return match ? Number(match[1] ?? match[2]) : 0;
}

/** End of the frontmatter block, or -1. Nothing may move into it. */
function frontmatterLimit(doc: Text): number {
  if (doc.lines < 2 || doc.line(1).text.trim() !== "---") return -1;
  for (let number = 2; number <= doc.lines; number += 1) {
    const line = doc.line(number);
    if (line.text.startsWith("---")) return line.to;
  }
  return -1;
}

/** Whole lines covering a node, without trailing blank lines. */
function lineRange(doc: Text, from: number, to: number): BlockRange {
  const start = doc.lineAt(from).from;
  let end = to;
  if (end > from && doc.sliceString(end - 1, end) === "\n") end -= 1;
  let last = doc.lineAt(end);
  while (last.number > 1 && last.from > start && last.text.trim() === "") {
    last = doc.line(last.number - 1);
  }
  return { from: start, to: last.to };
}

const blockCache = new WeakMap<EditorState, TopBlock[]>();

/**
 * The top-level blocks after the frontmatter. A drawn board is one of them,
 * also when HTML right above it runs on into its lines, as HTML does until a
 * blank line. A board inside a list item belongs to that list.
 */
function topLevelBlocks(state: EditorState, limit: number): TopBlock[] {
  const known = blockCache.get(state);
  if (known) return known;
  const tree = ensureSyntaxTree(state, state.doc.length, TREE_TIMEOUT_MS);
  if (!tree) return [];
  const boards = drawnBoards(state);
  const blocks: TopBlock[] = [];
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    const { from, to } = node;
    if (from <= limit) continue;
    const level = headingLevel(node);
    let start = from;
    for (const board of boards) {
      if (board.to <= start || board.from >= to) continue;
      const nested = node.name.endsWith("List") && from < board.from;
      if (nested && to >= board.to) continue;
      if (start < board.from)
        blocks.push({ from: start, to: board.from - 1, level });
      // Several nodes can lie in one board.
      if (blocks.at(-1)?.from !== board.from)
        blocks.push({ from: board.from, to: board.to, level: 0, board: true });
      start = board.to + 1;
    }
    if (start === from || start < to) blocks.push({ from: start, to, level });
  }
  blockCache.set(state, blocks);
  return blocks;
}

function listItemBlock(state: EditorState, item: SyntaxNode): MovableBlock {
  const list = item.parent;
  const items: SyntaxNode[] = [];
  for (let node = list?.firstChild ?? null; node; node = node.nextSibling) {
    if (node.name === "ListItem") items.push(node);
  }
  return {
    index: items.findIndex((node) => node.from === item.from),
    siblings: items.map((node) => lineRange(state.doc, node.from, node.to)),
    ordered: list?.name === "OrderedList",
    list: true,
  };
}

function headingSectionBlock(
  state: EditorState,
  blocks: TopBlock[],
  heading: TopBlock,
): MovableBlock {
  const { level } = heading;
  const headings = blocks.filter((block) => block.level > 0);
  const at = headings.indexOf(heading);
  // Sections of the same level under the same parent heading.
  let first = at;
  while (first > 0 && headings[first - 1].level >= level) first -= 1;
  let last = at;
  while (last < headings.length - 1 && headings[last + 1].level >= level) {
    last += 1;
  }
  const siblings: BlockRange[] = [];
  let index = -1;
  for (let k = first; k <= last; k += 1) {
    const node = headings[k];
    if (node.level !== level) continue;
    const next = headings
      .slice(k + 1)
      .find((candidate) => candidate.level <= level);
    const end = next ? next.from : state.doc.length;
    if (node.from === heading.from) index = siblings.length;
    siblings.push(lineRange(state.doc, node.from, end));
  }
  return { index, siblings, ordered: false };
}

/** The section of a heading that starts on a line, or null. */
export function headingSection(
  state: EditorState,
  from: number,
): BlockRange | null {
  const blocks = topLevelBlocks(state, frontmatterLimit(state.doc));
  const heading = blocks.find(
    (block) => block.level > 0 && state.doc.lineAt(block.from).from === from,
  );
  if (!heading) return null;
  const { index, siblings } = headingSectionBlock(state, blocks, heading);
  return siblings[index];
}

/**
 * The block on a line: the innermost list item (with its nested items), a
 * heading section, a drawn task board, or a top-level block after the
 * frontmatter.
 */
export function blockAtLine(
  state: EditorState,
  lineNumber: number,
): MovableBlock | null {
  const doc = state.doc;
  const line = doc.line(lineNumber);
  const indent = line.text.search(/\S/);
  if (indent < 0) return null;
  const limit = frontmatterLimit(doc);
  if (line.from <= limit) return null;
  const blocks = topLevelBlocks(state, limit);
  const pos = line.from + indent;
  const top = blocks.find((block) => block.from <= pos && pos <= block.to);
  if (!top) return null;
  const tree = top.board
    ? null
    : ensureSyntaxTree(state, doc.length, TREE_TIMEOUT_MS);
  for (
    let node: SyntaxNode | null = tree?.resolveInner(pos, 1) ?? null;
    node;
    node = node.parent
  ) {
    if (node.name === "ListItem") return listItemBlock(state, node);
  }
  if (top.level > 0) return headingSectionBlock(state, blocks, top);
  return {
    index: blocks.indexOf(top),
    siblings: blocks.map((node) => lineRange(doc, node.from, node.to)),
    ordered: false,
  };
}

const ORDERED_MARK = /^(\s*)(\d+)([.)])/;

/**
 * Gives a list item a new number. A longer or shorter number moves where the
 * item's content starts, so its indented lines shift with it and stay nested.
 */
function renumberItem(text: string, number: string): string {
  const match = ORDERED_MARK.exec(text);
  if (!match) return text;
  const [mark, space = "", old = "", end = ""] = match;
  const [first = "", ...rest] = text.slice(mark.length).split("\n");
  const shift = number.length - old.length;
  const lines = rest.map((line) => {
    if (shift > 0) return /^ +\S/.test(line) ? " ".repeat(shift) + line : line;
    const indent = /^ */.exec(line)?.[0].length ?? 0;
    return line.slice(Math.min(-shift, indent));
  });
  return [`${space}${number}${end}${first}`, ...lines].join("\n");
}

const HEADING_LINE = /^ {0,3}#{1,6}(?:\s|$)/;
const FENCE_LINE = /^ {0,3}(?:`{3,}|~{3,})/;

/**
 * Whether two blocks stay apart with only a line break between them. A
 * paragraph below a list, for one, would become part of its last item.
 */
function standApart(upper: string, lower: string): boolean {
  // HTML goes on until a blank line, whatever comes next.
  const tail = upper.split(/\n\s*\n/).at(-1) ?? "";
  if (/^\s*</m.test(tail)) return false;
  return (
    HEADING_LINE.test(lower) ||
    FENCE_LINE.test(lower) ||
    FENCE_LINE.test(upper) ||
    (HEADING_LINE.test(upper) && !upper.includes("\n"))
  );
}

/**
 * Moves sibling `from` to index `to`. Separators between positions stay in
 * place, so blank-line spacing does not drift, but blocks that would merge get
 * a blank line. Returns the change and where
 * the moved block starts afterwards, with its new text.
 */
export function reorderBlocks(
  doc: Text,
  block: MovableBlock,
  to: number,
): {
  change: { from: number; to: number; insert: string };
  start: number;
  text: string;
} {
  const { siblings, index } = block;
  const low = Math.min(index, to);
  const high = Math.max(index, to);
  const texts = siblings
    .slice(low, high + 1)
    .map((range) => doc.sliceString(range.from, range.to));
  const gaps: string[] = [];
  for (let k = low; k < high; k += 1) {
    gaps.push(doc.sliceString(siblings[k].to, siblings[k + 1].from));
  }
  const order = [...texts];
  const [moved] = order.splice(index - low, 1);
  order.splice(to - low, 0, moved);
  // Extra break for new neighbours that have only one between them.
  const extra = (gap: string, upper: string, lower: string) =>
    !block.list && gap.split("\n").length === 2 && !standApart(upper, lower)
      ? "\n"
      : "";
  const textOf = (range?: BlockRange) =>
    range && doc.sliceString(range.from, range.to);
  // What stands around the moved blocks, which may be no sibling of theirs.
  const first = doc.lineAt(siblings[low].from).number;
  const last = doc.lineAt(siblings[high].to).number;
  const above = first > 1 ? doc.line(first - 1).text : "";
  const below = last < doc.lines ? doc.line(last + 1).text : "";
  const position = texts.map((_, k) => low + k);
  position.splice(to - low, 0, ...position.splice(index - low, 1));
  if (block.ordered) {
    // Numbers belong to positions, so the list still counts in order.
    const numbers = texts.map((text) => ORDERED_MARK.exec(text)?.[2]);
    if (numbers.every((number) => number !== undefined)) {
      for (let k = 0; k < order.length; k += 1) {
        order[k] = renumberItem(order[k], numbers[k] ?? "");
      }
    }
  }
  let insert = above.trim()
    ? extra("\n", textOf(siblings[low - 1]) ?? above, order[0])
    : "";
  let start = siblings[low].from;
  for (let k = 0; k < order.length; k += 1) {
    if (k === to - low) start = siblings[low].from + insert.length;
    insert += order[k];
    if (k === order.length - 1) break;
    if (position[k + 1] !== position[k] + 1)
      insert += extra(gaps[k], order[k], order[k + 1]);
    insert += gaps[k];
  }
  if (below.trim()) {
    const next = textOf(siblings[high + 1]) ?? below;
    insert += extra("\n", order[order.length - 1], next);
  }
  return {
    change: { from: siblings[low].from, to: siblings[high].to, insert },
    start,
    text: order[to - low],
  };
}

/** Where `offset` is after renumbering, which only changes line starts. */
function offsetAfter(before: string, after: string, offset: number): number {
  const line = before.slice(0, offset).split("\n").length - 1;
  const old = before.split("\n");
  const next = after.split("\n");
  const end = (lines: string[]) => lines.slice(0, line + 1).join("\n").length;
  const fromEnd = Math.min(end(old) - offset, next[line].length);
  return end(next) - fromEnd;
}

/** Dispatches a move of `block` to sibling index `to`, keeping the cursor. */
export function moveBlockTo(
  view: EditorView,
  block: MovableBlock,
  to: number,
): boolean {
  if (to === block.index || to < 0 || to >= block.siblings.length) {
    return false;
  }
  const state = view.state;
  const source = block.siblings[block.index];
  const { change, start, text } = reorderBlocks(state.doc, block, to);
  const before = state.doc.sliceString(source.from, source.to);
  const keep = (pos: number) =>
    pos >= source.from && pos <= source.to
      ? start + offsetAfter(before, text, pos - source.from)
      : null;
  const main = state.selection.main;
  const anchor = keep(main.anchor);
  const head = keep(main.head);
  view.dispatch({
    changes: change,
    selection:
      anchor !== null && head !== null
        ? EditorSelection.range(anchor, head)
        : EditorSelection.cursor(start),
    scrollIntoView: true,
    userEvent: "move.block",
  });
  return true;
}

/**
 * Moves the selected lines past a drawn board as a whole, and a board among
 * them with them. Returns false when no board is in the way.
 */
function moveLinesPastBoard(view: EditorView, direction: -1 | 1): boolean {
  const { doc, selection } = view.state;
  const boards = drawnBoards(view.state);
  const lines = selectedLines(view.state);
  const near = lines.some(({ from, to }) =>
    boards.some((board) => board.from <= to + 1 && board.to >= from - 1),
  );
  if (!near) return false;
  // Several cursors would each need their own way around, so they stay.
  if (lines.length > 1) return true;
  const [{ from, to }] = lines;
  if (direction < 0 ? from === 0 : to === doc.length) return true;
  const edge = direction < 0 ? from - 1 : to + 1;
  const other =
    boards.find((board) => board.from <= edge && edge <= board.to) ??
    doc.lineAt(edge);
  const moved = doc.sliceString(from, to);
  const passed = doc.sliceString(other.from, other.to);
  const shift = direction * (passed.length + 1);
  const { anchor, head } = selection.main;
  const place = (pos: number) => Math.min(pos + shift, doc.length);
  view.dispatch({
    changes: {
      from: Math.min(from, other.from),
      to: Math.max(to, other.to),
      insert: direction < 0 ? `${moved}\n${passed}` : `${passed}\n${moved}`,
    },
    selection: EditorSelection.range(place(anchor), place(head)),
    scrollIntoView: true,
    userEvent: "move.line",
  });
  return true;
}

function moveSelectedBlock(view: EditorView, direction: -1 | 1): boolean {
  const state = view.state;
  if (state.readOnly) return false;
  if (state.selection.ranges.length > 1)
    return moveLinesPastBoard(view, direction);
  const main = state.selection.main;
  const doc = state.doc;
  const block = blockAtLine(state, doc.lineAt(main.head).number);
  if (!block || block.index < 0) return moveLinesPastBoard(view, direction);
  const range = block.siblings[block.index];
  // A selection that leaves the block is a plain line move.
  if (main.from < range.from || main.to > range.to)
    return moveLinesPastBoard(view, direction);
  const target = block.index + direction;
  if (target < 0 || target >= block.siblings.length) return true;
  return moveBlockTo(view, block, target);
}

export const moveBlockUp: Command = (view) => moveSelectedBlock(view, -1);
export const moveBlockDown: Command = (view) => moveSelectedBlock(view, 1);

/** Binds ahead of the default keymap; unhandled cases fall through. */
export const blockMoveKeymap: KeyBinding[] = [
  { key: "Alt-ArrowUp", run: moveBlockUp },
  { key: "Alt-ArrowDown", run: moveBlockDown },
];
