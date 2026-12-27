/**
 * Moves list items in and out of the items around them. Markdown nests an item
 * by the column where the text above it starts, so the step is not the same
 * for each list: two spaces below `- `, three below `1. ` and four below `10. `.
 */

import { Text } from "@codemirror/state";
import { findFenceBlocks } from "@/features/editor/extensions/fence-blocks";

/** What a line is when it holds no Markdown of its own. */
type FixedLine = "open" | "code" | "close" | "properties" | null;

interface LineEdit {
  /** Counted from 0. */
  line: number;
  from: number;
  to: number;
  insert: string;
}

interface Item {
  line: number;
  /** Columns where the marker and the text start. */
  indent: number;
  content: number;
  /** Set for items of a numbered list. */
  number?: number;
  digits: number;
  parent: Item | null;
  children: Item[];
  /** Lines of the item itself, without its children. */
  body: number[];
  /** Text after the last child ends that list. */
  ended: boolean;
  /** No item right before it belongs to the same list. */
  first: boolean;
  /** The number of the item that stood before it. */
  before?: number;
  /** Where the item went. Items below a moved one only follow it. */
  moved?: "in" | "out" | "margin" | "adopted";
}

const ITEM = /^([ \t]*)(?:[-*+]|(\d{1,9})[.)])(?:([ \t]+)|$)/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
/** Lines that end a list item without a blank line before them. */
const BLOCK = /^\s*(?:#{1,6}(?:\s|$)|>|`{3}|~{3})/;

/** The column after white space that starts at another column. */
function columnAfter(space: string, start = 0): number {
  let column = start;
  for (const character of space)
    column += character === "\t" ? 4 - (column % 4) : 1;
  return column;
}
const spaceOf = (text: string) => /^[ \t]*/.exec(text)?.[0] ?? "";

function itemAt(text: string, line: number): Item | null {
  const found = RULE.test(text) ? null : ITEM.exec(text);
  if (!found) return null;
  const [whole, space, digits = "", gap = ""] = found;
  const indent = columnAfter(space);
  const marker = indent + digits.length + 1;
  const wide = columnAfter(gap, marker);
  // After more than four spaces, the text is code inside the item.
  const content =
    whole.length === text.length || wide - marker > 4 ? marker + 1 : wide;
  return {
    line,
    indent,
    content,
    number: digits ? Number(digits) : undefined,
    digits: digits.length,
    parent: null,
    children: [],
    body: [],
    ended: false,
    first: true,
  };
}

/** The items of a note, below a root that stands for the page. */
function readItems(lines: string[], fixed: FixedLine[]) {
  const root = itemAt("-", -1) as Item;
  root.content = 0;
  const byLine = new Map<number, Item>();
  let top = root;
  let blank = true;
  const closeAt = (indent: number) => {
    let last: Item | null = null;
    while (top.parent && top.content > indent) {
      last = top;
      top = top.parent;
    }
    return last;
  };
  lines.forEach((text, line) => {
    const kind = fixed[line];
    if (kind === "code" || kind === "close") {
      top.body.push(line);
      blank = false;
      return;
    }
    if (!text.trim()) {
      blank = true;
      return;
    }
    const indent = columnAfter(spaceOf(text));
    const item = kind ? null : itemAt(text, line);
    if (item) {
      const before = closeAt(indent);
      item.parent = top;
      item.first = !before || top.ended;
      if (!item.first) item.before = before?.number;
      top.children.push(item);
      top.ended = false;
      top = item;
      byLine.set(line, item);
    } else {
      // Text right below an item goes on with it, whatever its indent is.
      if (blank || kind || BLOCK.test(text) || RULE.test(text)) {
        closeAt(indent);
        top.ended = true;
      }
      top.body.push(line);
    }
    blank = false;
  });
  return { root, byLine };
}

function place(item: Item, parent: Item, at: number) {
  item.parent?.children.splice(item.parent.children.indexOf(item), 1);
  item.parent = parent;
  parent.children.splice(at, 0, item);
}

/** Each item goes into the one above it. The first of a list has none. */
function moveIn(chosen: Item[]) {
  const stays = new Set<Item>();
  for (const item of chosen) {
    const list = (item.parent as Item).children;
    const above = list[list.indexOf(item) - 1];
    if (item.first || !above || stays.has(above)) {
      // Those chosen with it stay beside it.
      stays.add(item);
      continue;
    }
    item.first = above.ended || !above.children.length;
    above.ended = false;
    place(item, above, above.children.length);
    item.moved = "in";
  }
}

/** Each item goes below its parent and takes the items after it along. */
function moveOut(chosen: Item[], root: Item) {
  // From the last one up, so that they keep their order.
  for (const item of [...chosen].reverse()) {
    const parent = item.parent as Item;
    if (parent === root) {
      item.moved = "margin";
      continue;
    }
    const after = parent.children.slice(parent.children.indexOf(item) + 1);
    for (const next of after) {
      next.first ||= item.ended || !item.children.length;
      item.ended = false;
      place(next, item, item.children.length);
      next.moved ??= "adopted";
    }
    const outer = parent.parent as Item;
    place(item, outer, outer.children.indexOf(parent) + 1);
    item.first = false;
    item.moved = "out";
  }
}

/** Where an item and its text now start, and its number. */
interface Placed {
  indent: number;
  content: number;
  shift: number;
  number?: number;
}

function numberFor(item: Item, before: Placed | null, repeats: boolean) {
  if (item.number === undefined) return undefined;
  const goesOn = before?.number === undefined ? 1 : before.number + 1;
  if (item.moved === "in" || item.moved === "out")
    return repeats ? before?.number : goesOn;
  // A list inside an item has to start with 1.
  if (!before) return item.moved === "adopted" ? 1 : item.number;
  const counted = item.before !== undefined && item.number === item.before + 1;
  return counted && before.number !== undefined && before.number !== item.before
    ? goesOn
    : item.number;
}

function indentFor(item: Item, before: Placed | null, parent: Placed) {
  if (item.moved === "margin") return 0;
  const least = parent.content;
  if (item.moved) {
    if (before) return before.indent;
    return item.moved === "adopted"
      ? Math.min(least + 3, Math.max(least, item.indent))
      : least;
  }
  const indent = Math.max(least, item.indent + parent.shift);
  // It stays beside the item before it, also when that one moved left.
  return before && indent >= before.content ? before.indent : indent;
}

/** Moves the text of a line by a number of columns. */
function shiftLine(text: string, line: number, by: number): LineEdit | null {
  if (!by || !text.trim()) return null;
  const space = spaceOf(text);
  if (space.includes("\t"))
    return {
      line,
      from: 0,
      to: space.length,
      insert: " ".repeat(Math.max(0, columnAfter(space) + by)),
    };
  return by > 0
    ? { line, from: 0, to: 0, insert: " ".repeat(by) }
    : { line, from: 0, to: Math.min(space.length, -by), insert: "" };
}

/**
 * The changes that move the chosen lines' list items in or out, or `null` when
 * no chosen line is a list item. Everything inside an item moves with it, and
 * numbers go on from the item above. `within` has the lines of those items.
 */
function indentListItems(
  lines: string[],
  fixed: FixedLine[],
  chosen: number[],
  less: boolean,
): { edits: LineEdit[]; within: Set<number> } | null {
  const { root, byLine } = readItems(lines, fixed);
  const items = new Set(chosen.flatMap((line) => byLine.get(line) ?? []));
  if (!items.size) return null;
  const inside = (item: Item | null): boolean =>
    !!item && (items.has(item) || inside(item.parent));
  const outermost = [...items].filter((item) => !inside(item.parent));
  const within = new Set<number>();
  const collect = (item: Item) => {
    for (const line of item.body) within.add(line);
    item.children.forEach(collect);
  };
  outermost.forEach(collect);
  if (less) moveOut(outermost, root);
  else moveIn(outermost);

  const edits: LineEdit[] = [];
  const add = (edit: LineEdit | null) => {
    if (edit) edits.push(edit);
  };
  const write = (list: Item[], parent: Placed) => {
    let last: Placed | null = null;
    let repeats = false;
    for (const item of list) {
      const before: Placed | null = item.first ? null : last;
      const number = numberFor(item, before, repeats && !!before);
      const indent = indentFor(item, before, parent);
      const wider =
        number === undefined ? 0 : String(number).length - item.digits;
      const renumbered = number !== item.number;
      const content =
        indent + item.content - item.indent + (renumbered ? wider : 0);
      const shift = content - item.content;
      const text = lines[item.line];
      add(shiftLine(text, item.line, indent - item.indent));
      if (renumbered) {
        const from = spaceOf(text).length;
        add({
          line: item.line,
          from,
          to: from + item.digits,
          insert: String(number),
        });
      }
      for (const line of item.body)
        if (columnAfter(spaceOf(lines[line])) >= item.content)
          add(shiftLine(lines[line], line, shift));
      repeats = !!before && number !== undefined && before.number === number;
      last = { indent, content, shift, number };
      write(item.children, last);
    }
  };
  write(root.children, { indent: 0, content: 0, shift: 0 });
  return { edits, within };
}

const CODE_STEP = 2;

/** What each line is, for lines in which a `-` starts no list item. */
function fixedLines(lines: string[], properties: number): FixedLine[] {
  const fixed = new Array<FixedLine>(lines.length).fill(null);
  fixed.fill("properties", 0, properties);
  for (const { openLine, closeLine } of findFenceBlocks(Text.of(lines))) {
    fixed.fill("code", openLine, closeLine ?? lines.length);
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
  chosen: number[],
  less: boolean,
): LineEdit[] | null {
  const code = chosen.filter(
    (line) =>
      fixed[line] === "code" ||
      (fixed[line] === "properties" && /^\s*-\s/.test(lines[line])),
  );
  if (!code.length) return null;
  return code.flatMap((line) => {
    const text = lines[line];
    if (!less) {
      // An empty line takes the step only when the cursor is in it.
      if (!text.trim() && chosen.length > 1) return [];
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

/** The mark of one quote around a line. */
const QUOTE = /^[ \t]*> ?/;

/**
 * The changes that move list items and code of the chosen lines, counted from
 * 0. The text of a quote is read on its own, without its marks. The result is
 * `null` when the lines hold nothing to move.
 */
export function indentText(
  lines: string[],
  chosen: ReadonlySet<number>,
  less: boolean,
  { properties = 0 } = {},
): LineEdit[] | null {
  const fixed = fixedLines(lines, properties);
  const marks = lines.map((text, line) =>
    fixed[line] ? null : (QUOTE.exec(text)?.[0] ?? null),
  );
  const own = [...chosen].filter((line) => marks[line] === null);
  const items = indentListItems(lines, fixed, own, less);
  let edits = items?.edits ?? indentCode(lines, fixed, own, less);
  for (let start = 0; start < lines.length; start += 1) {
    if (marks[start] === null) continue;
    let end = start;
    while (end < lines.length && marks[end] !== null) end += 1;
    // A quote in an item that moves only follows it.
    const inQuote = new Set<number>();
    for (let line = start; line < end; line += 1)
      if (chosen.has(line) && !items?.within.has(line))
        inQuote.add(line - start);
    const found =
      inQuote.size > 0 &&
      indentText(
        lines
          .slice(start, end)
          .map((text, line) => text.slice(marks[start + line]?.length)),
        inQuote,
        less,
      );
    if (found)
      edits = [
        ...(edits ?? []),
        ...found.map((edit) => {
          const line = start + edit.line;
          const mark = marks[line] ?? "";
          // The first space after a mark belongs to the mark.
          const space = mark.endsWith(">") && edit.insert.startsWith(" ");
          return {
            line,
            from: mark.length + edit.from,
            to: mark.length + edit.to,
            insert: space ? ` ${edit.insert}` : edit.insert,
          };
        }),
      ];
    start = end - 1;
  }
  return edits;
}
