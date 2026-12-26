import {
  type EditorState,
  type Range,
  StateField,
  type Text,
} from "@codemirror/state";
import {
  type Command,
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  WidgetType,
} from "@codemirror/view";
import {
  fenceBlocksOf,
  lineFenceRole,
} from "@/features/editor/extensions/fence-blocks";
import { inlineMarkdown } from "@/features/editor/extensions/inline-markdown";
import { linkOpener } from "@/features/editor/extensions/link-clicks";
import { frontmatterEnd } from "@/features/editor/extensions/live-preview-decorations";
import { shouldLimitDecorations } from "@/features/editor/extensions/performance-mode";

export interface TableCell {
  text: string;
  /** Column of the line where the text starts. */
  at: number;
}
type Align = "left" | "center" | "right" | "";

export interface EditorTable {
  from: number;
  to: number;
  text: string;
  align: Align[];
}

/** Splits a table row at its pipes. An escaped pipe is part of a cell. */
export function tableCells(line: string): TableCell[] {
  const cells: TableCell[] = [];
  let start = 0;
  const push = (end: number) => {
    const raw = line.slice(start, end);
    const lead = raw.length - raw.trimStart().length;
    cells.push({
      text: raw.trim().replaceAll("\\|", "|"),
      at: raw.trim() ? start + lead : Math.min(end, start + 1),
    });
  };
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === "\\") index += 1;
    else if (line[index] === "|") {
      if (line.slice(0, index).trim()) push(index);
      start = index + 1;
    }
  }
  if (line.slice(start).trim()) push(line.length);
  return cells;
}

const DELIMITER =
  /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

function alignments(line: string): Align[] | null {
  if (!line.includes("|") || !DELIMITER.test(line)) return null;
  return tableCells(line).map(({ text }) => {
    const left = text.startsWith(":");
    const right = text.endsWith(":");
    return left && right ? "center" : right ? "right" : left ? "left" : "";
  });
}

/** Lines that end a table without a blank line before them. */
const OTHER_BLOCK = /^ {0,3}(#{1,6}\s|>|```|~~~|<!--)/;

export function findTables(
  doc: Text,
  skipLine: (number: number) => boolean = () => false,
): EditorTable[] {
  const tables: EditorTable[] = [];
  for (let number = 1; number < doc.lines; number += 1) {
    const header = doc.line(number);
    if (
      !header.text.includes("|") ||
      /^(\t| {4})/.test(header.text) ||
      skipLine(number)
    )
      continue;
    const align = alignments(doc.line(number + 1).text);
    if (!align || align.length !== tableCells(header.text).length) continue;
    let last = number + 1;
    while (last < doc.lines) {
      const { text } = doc.line(last + 1);
      if (!text.trim() || !text.includes("|") || OTHER_BLOCK.test(text)) break;
      last += 1;
    }
    const { to } = doc.line(last);
    tables.push({
      from: header.from,
      to,
      text: doc.sliceString(header.from, to),
      align,
    });
    number = last;
  }
  return tables;
}

class TableWidget extends WidgetType {
  constructor(private readonly table: EditorTable) {
    super();
  }
  eq(other: TableWidget) {
    return other.table.text === this.table.text;
  }
  get estimatedHeight() {
    return this.table.text.split("\n").length * 34;
  }
  toDOM(view: EditorView) {
    const { text, align } = this.table;
    const lines = text.split("\n");
    const frame = document.createElement("div");
    frame.className = "cm-copper-table-frame";
    const table = document.createElement("table");
    table.className = "cm-copper-table";
    const head = table.createTHead();
    const body = table.createTBody();
    let offset = 0;
    for (const [index, line] of lines.entries()) {
      if (index !== 1) {
        const row = (index ? body : head).insertRow();
        const cells = tableCells(line);
        for (const [column, side] of align.entries()) {
          const cell = document.createElement(index ? "td" : "th");
          if (!index) cell.setAttribute("scope", "col");
          if (side) cell.style.textAlign = side;
          const written = cells[column];
          cell.dataset.at = String(offset + (written?.at ?? line.length));
          if (written) cell.append(inlineMarkdown(written.text));
          row.append(cell);
        }
      }
      offset += line.length + 1;
    }
    frame.append(table);
    frame.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      const target = event.target as Element;
      const link = target.closest<HTMLElement>("[data-wiki],[data-href]");
      event.preventDefault();
      if (link && (event.metaKey || event.ctrlKey)) {
        const { wiki, href = "" } = link.dataset;
        const open = view.state.facet(linkOpener)[0];
        if (wiki) open?.({ kind: "wiki", target: wiki });
        else if (/^https?:/i.test(href)) open?.({ kind: "url", target: href });
        else if (href && !/^([a-z][a-z\d+.-]*:|#)/i.test(href))
          open?.({ kind: "path", target: href });
        return;
      }
      const at = Number(
        target.closest<HTMLElement>("[data-at]")?.dataset.at ?? 0,
      );
      view.dispatch({
        selection: { anchor: view.posAtDOM(frame) + at },
        scrollIntoView: true,
      });
      view.focus();
    });
    return frame;
  }
  ignoreEvent() {
    return true;
  }
}

interface TablesValue {
  tables: EditorTable[];
  /** Start of each table whose Markdown shows. */
  source: string;
  decorations: DecorationSet;
}

function read(state: EditorState): EditorTable[] {
  if (shouldLimitDecorations(state)) return [];
  const fences = fenceBlocksOf(state);
  const skip = frontmatterEnd(state.doc);
  return findTables(
    state.doc,
    (number) =>
      state.doc.line(number).from <= skip ||
      lineFenceRole(fences, number, state.doc.lines) !== null,
  );
}

function value(state: EditorState, tables: EditorTable[]): TablesValue {
  const touched = (table: EditorTable) =>
    state.selection.ranges.some(
      (range) => range.from <= table.to && range.to >= table.from,
    );
  const drawn: Range<Decoration>[] = [];
  const source: number[] = [];
  for (const table of tables)
    if (touched(table)) source.push(table.from);
    else
      drawn.push(
        Decoration.replace({
          widget: new TableWidget(table),
          block: true,
        }).range(table.from, table.to),
      );
  return { tables, source: source.join(), decorations: Decoration.set(drawn) };
}

const tablesField = StateField.define<TablesValue>({
  create: (state) => value(state, read(state)),
  update(current, transaction) {
    if (transaction.docChanged)
      return value(transaction.state, read(transaction.state));
    if (!transaction.selection || !current.tables.length) return current;
    const next = value(transaction.state, current.tables);
    return next.source === current.source ? current : next;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (tables) => tables.decorations),
});

/** Goes into a drawn table, which the cursor would otherwise jump over. */
const enterTable =
  (down: boolean): Command =>
  (view) => {
    const { doc, selection } = view.state;
    const range = selection.main;
    if (!range.empty) return false;
    const line = doc.lineAt(range.head);
    const next = line.number + (down ? 1 : -1);
    if (next < 1 || next > doc.lines) return false;
    // A wrapped line has rows of its own to go through first.
    const moved = view.moveVertically(range, down);
    if (moved.head >= line.from && moved.head <= line.to) {
      const row = view.coordsAtPos(range.head);
      const other = view.coordsAtPos(moved.head);
      if (row && other && Math.abs(row.top - other.top) > 2) return false;
    }
    const target = doc.line(next);
    const table = view.state
      .field(tablesField, false)
      ?.tables.find(({ from, to }) => target.from >= from && target.to <= to);
    if (!table) return false;
    view.dispatch({
      selection: {
        anchor: Math.min(target.to, target.from + range.head - line.from),
      },
      scrollIntoView: true,
      userEvent: "select",
    });
    return true;
  };

/** Draws tables in place of their Markdown while the cursor is elsewhere. */
export const tables = [
  tablesField,
  keymap.of([
    { key: "ArrowDown", run: enterTable(true) },
    { key: "ArrowUp", run: enterTable(false) },
  ]),
];
