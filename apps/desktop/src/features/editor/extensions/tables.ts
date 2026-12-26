import { isolateHistory, redo, undo } from "@codemirror/commands";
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
import {
  type Align,
  cellSource,
  changeCell,
  changeTable,
  type TableCell,
  type TableChange,
  tableAlignments,
  tableCells,
} from "../../../../shared/table-edit";

export interface EditorTable {
  from: number;
  to: number;
  text: string;
  align: Align[];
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
    const align = tableAlignments(doc.line(number + 1).text);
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

/** What each drawn table shows now. The widget changes while its DOM stays. */
const shown = new WeakMap<HTMLElement, EditorTable>();

const placeOf = (cell: HTMLElement) => ({
  row: Number(cell.dataset.row),
  column: Number(cell.dataset.column),
});

function frameOf(node: Element | null) {
  return node?.closest<HTMLElement>(".cm-copper-table-frame") ?? null;
}

const cellAt = (frame: HTMLElement, row: number, column: number) =>
  frame.querySelector<HTMLElement>(
    `[data-row="${row}"][data-column="${column}"]`,
  );

function caretOffset(cell: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !cell.contains(selection.focusNode))
    return null;
  const range = selection.getRangeAt(0);
  const before = document.createRange();
  before.selectNodeContents(cell);
  before.setEnd(range.startContainer, range.startOffset);
  const from = before.toString().length;
  return { from, to: from + range.toString().length };
}

function putCaret(cell: HTMLElement, from: number, to = from) {
  const text = cell.firstChild;
  const range = document.createRange();
  if (text instanceof window.Text) {
    range.setStart(text, Math.min(from, text.length));
    range.setEnd(text, Math.min(to, text.length));
  } else range.selectNodeContents(cell);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Shows the Markdown of a cell and puts the cursor in it. */
function startCell(view: EditorView, cell: HTMLElement, caret?: number) {
  if (view.state.readOnly) return false;
  if (document.activeElement !== cell) {
    cell.setAttribute("contenteditable", "plaintext-only");
    cell.textContent = cell.dataset.text ?? "";
    cell.focus();
  }
  putCaret(cell, caret ?? cell.textContent?.length ?? 0);
  cell.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  return true;
}

function drawCell(cell: HTMLElement, text: string) {
  cell.dataset.text = text;
  cell.replaceChildren(inlineMarkdown(text));
}

/** Puts the cursor in a cell of the table that starts at a position. */
export function focusTableCell(
  view: EditorView,
  from: number,
  row: number,
  column: number,
  selectText = false,
): boolean {
  for (const frame of view.contentDOM.querySelectorAll<HTMLElement>(
    ".cm-copper-table-frame",
  )) {
    if (view.posAtDOM(frame) !== from) continue;
    const cell = cellAt(frame, row, column);
    if (!cell || !startCell(view, cell)) return false;
    if (selectText) putCaret(cell, 0, cell.textContent?.length);
    return true;
  }
  return false;
}

/** Leaves a table for the line above or below it, making one if needed. */
function leaveTable(view: EditorView, frame: HTMLElement, down: boolean) {
  const table = shown.get(frame);
  if (!table) return;
  const from = view.posAtDOM(frame);
  const to = from + table.text.length;
  const { doc } = view.state;
  view.focus();
  if (down)
    view.dispatch({
      ...(to === doc.length ? { changes: { from: to, insert: "\n" } } : {}),
      selection: { anchor: to + 1 },
      scrollIntoView: true,
    });
  else
    view.dispatch({
      ...(from === 0 ? { changes: { from: 0, insert: "\n" } } : {}),
      selection: { anchor: Math.max(0, from - 1) },
      scrollIntoView: true,
    });
}

export interface TablePlace {
  frame: HTMLElement;
  row: number;
  column: number;
  rows: number;
  columns: number;
  align: Align;
}

/** The cell under an element, for the menu of the editor. */
export function tablePlace(node: Element | null): TablePlace | null {
  const cell = node?.closest<HTMLElement>("[data-row]");
  const frame = frameOf(cell ?? null);
  const table = frame && shown.get(frame);
  if (!cell || !frame || !table) return null;
  const place = placeOf(cell);
  return {
    frame,
    ...place,
    rows: table.text.split("\n").length - 1,
    columns: table.align.length,
    align: table.align[place.column] ?? "",
  };
}

/** Changes the shape of a table as one undo step and keeps the place in it. */
export function reshapeTable(
  view: EditorView,
  { frame, row, column }: Pick<TablePlace, "frame" | "row" | "column">,
  change: TableChange,
) {
  const table = shown.get(frame);
  if (!table || view.state.readOnly) return;
  const insert = changeTable(table.text, change);
  if (insert === null) return;
  const from = view.posAtDOM(frame);
  const to = from + table.text.length;
  view.dispatch({
    changes: { from, to, insert },
    annotations: isolateHistory.of("full"),
    userEvent: "input.table",
  });
  const rows = insert.split("\n").length - 1;
  const columns = tableCells(insert.split("\n")[0]).length;
  const next = {
    row: change.kind === "insert-row" ? Math.max(1, change.at) : row,
    column: change.kind === "insert-column" ? change.at : column,
  };
  focusTableCell(
    view,
    from,
    Math.min(next.row, rows - 1),
    Math.min(next.column, columns - 1),
  );
}

/** Shows the Markdown of a table with the cursor in the same cell. */
export function editTableSource(
  view: EditorView,
  { frame, row, column }: Pick<TablePlace, "frame" | "row" | "column">,
) {
  const table = shown.get(frame);
  if (!table) return;
  const lines = table.text.split("\n");
  const index = row ? row + 1 : 0;
  const start = lines
    .slice(0, index)
    .reduce((length, line) => length + line.length + 1, 0);
  const at =
    tableCells(lines[index] ?? "")[column]?.at ?? lines[index]?.length ?? 0;
  view.dispatch({
    selection: { anchor: view.posAtDOM(frame) + start + at },
    scrollIntoView: true,
  });
  view.focus();
}

const WRAPS: Record<string, string> = { b: "**", i: "*", e: "`" };

/** The cell that is being edited in an editor. */
export function editedCell(view: EditorView): HTMLElement | null {
  const cell = view.dom.ownerDocument.activeElement;
  return cell instanceof HTMLElement &&
    cell.dataset.row !== undefined &&
    view.contentDOM.contains(cell)
    ? cell
    : null;
}

/** Puts a mark such as `**` around the selection in a cell. */
export function markCell(view: EditorView, cell: HTMLElement, mark: string) {
  const caret = caretOffset(cell);
  if (!caret || view.state.readOnly) return;
  const text = cell.textContent ?? "";
  cell.textContent =
    text.slice(0, caret.from) +
    mark +
    text.slice(caret.from, caret.to) +
    mark +
    text.slice(caret.to);
  putCaret(cell, caret.from + mark.length, caret.to + mark.length);
  saveCell(view, cell);
}

function onCellKey(view: EditorView, cell: HTMLElement, event: KeyboardEvent) {
  const frame = frameOf(cell);
  const table = frame && shown.get(frame);
  if (!frame || !table || event.isComposing) return;
  const { row, column } = placeOf(cell);
  const columns = table.align.length;
  const rows = table.text.split("\n").length - 1;
  const go = (nextRow: number, nextColumn: number, caret?: number) => {
    const next = cellAt(frame, nextRow, nextColumn);
    if (next) startCell(view, next, caret);
  };
  const done = () => {
    event.preventDefault();
    event.stopPropagation();
  };
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  if (mod && (key === "z" || key === "y")) {
    done();
    (key === "y" || event.shiftKey ? redo : undo)(view);
    return;
  }
  const caret = caretOffset(cell);
  const text = cell.textContent ?? "";
  if (mod && WRAPS[key] && caret && !event.shiftKey && !event.altKey) {
    done();
    markCell(view, cell, WRAPS[key]);
    return;
  }
  if (mod || event.altKey) return;
  switch (event.key) {
    case "Tab": {
      done();
      const at = row * columns + column + (event.shiftKey ? -1 : 1);
      if (at < 0) leaveTable(view, frame, false);
      else if (at >= rows * columns)
        reshapeTable(
          view,
          { frame, row: rows, column: 0 },
          { kind: "insert-row", at: rows },
        );
      else go(Math.floor(at / columns), at % columns);
      return;
    }
    case "Enter":
      done();
      if (row + 1 < rows) go(row + 1, column);
      else leaveTable(view, frame, true);
      return;
    case "Escape":
      done();
      leaveTable(view, frame, true);
      return;
    case "ArrowUp":
    case "ArrowDown": {
      if (event.shiftKey) return;
      const down = event.key === "ArrowDown";
      // A cell with several rows of text is gone through first.
      const range = window.getSelection()?.rangeCount
        ? window.getSelection()?.getRangeAt(0).getBoundingClientRect()
        : undefined;
      const box = cell.getBoundingClientRect();
      if (range?.height) {
        const left = down ? box.bottom - range.bottom : range.top - box.top;
        if (left > range.height) return;
      }
      done();
      if (down ? row + 1 < rows : row > 0)
        go(row + (down ? 1 : -1), column, caret?.from);
      else leaveTable(view, frame, down);
      return;
    }
    case "ArrowLeft":
      if (event.shiftKey || !caret || caret.to > 0) return;
      done();
      if (row || column)
        go(column ? row : row - 1, column ? column - 1 : columns - 1);
      return;
    case "ArrowRight":
      if (event.shiftKey || !caret || caret.from < text.length) return;
      done();
      if (column + 1 < columns) go(row, column + 1, 0);
      else if (row + 1 < rows) go(row + 1, 0, 0);
  }
}

/** Writes what a cell shows to the note. */
function saveCell(view: EditorView, cell: HTMLElement) {
  const frame = frameOf(cell);
  const table = frame && shown.get(frame);
  if (!frame || !table) return;
  const text = cell.textContent ?? "";
  if (cellSource(text) === cellSource(cell.dataset.text ?? "")) return;
  cell.dataset.text = text;
  const { row, column } = placeOf(cell);
  const change = changeCell(table.text, row, column, text);
  if (!change) return;
  const from = view.posAtDOM(frame);
  view.dispatch({
    changes: {
      from: from + change.from,
      to: from + change.to,
      insert: change.insert,
    },
    userEvent: "input.type",
  });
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
  private cells(): TableCell[][] {
    return this.table.text
      .split("\n")
      .filter((_, index) => index !== 1)
      .map(tableCells);
  }
  toDOM(view: EditorView) {
    const { align } = this.table;
    const frame = document.createElement("div");
    frame.className = "cm-copper-table-frame";
    shown.set(frame, this.table);
    const table = document.createElement("table");
    table.className = "cm-copper-table";
    const head = table.createTHead();
    const body = table.createTBody();
    for (const [index, cells] of this.cells().entries()) {
      const row = (index ? body : head).insertRow();
      for (const [column, side] of align.entries()) {
        const cell = document.createElement(index ? "td" : "th");
        if (!index) cell.setAttribute("scope", "col");
        cell.dir = "auto";
        cell.tabIndex = -1;
        if (side) cell.style.textAlign = side;
        cell.dataset.row = String(index);
        cell.dataset.column = String(column);
        drawCell(cell, cells[column]?.text ?? "");
        row.append(cell);
      }
    }
    const add = (label: string, name: string, run: () => void) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `cm-copper-table-add cm-copper-table-add-${name}`;
      button.textContent = "+";
      button.title = label;
      button.setAttribute("aria-label", label);
      // The cells and the menu do the same with the keyboard.
      button.tabIndex = -1;
      button.addEventListener("mousedown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        run();
      });
      return button;
    };
    const size = () => {
      const { text, align: sides } = shown.get(frame) ?? this.table;
      return { rows: text.split("\n").length - 1, columns: sides.length };
    };
    frame.append(
      table,
      add("Add a column", "column", () => {
        const { columns } = size();
        reshapeTable(
          view,
          { frame, row: 0, column: columns },
          { kind: "insert-column", at: columns },
        );
      }),
      add("Add a row", "row", () => {
        const { rows } = size();
        reshapeTable(
          view,
          { frame, row: rows, column: 0 },
          { kind: "insert-row", at: rows },
        );
      }),
    );
    frame.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      const target = event.target as Element;
      const link = target.closest<HTMLElement>("[data-wiki],[data-href]");
      if (link && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        const { wiki, href = "" } = link.dataset;
        const open = view.state.facet(linkOpener)[0];
        if (wiki) open?.({ kind: "wiki", target: wiki });
        else if (/^https?:/i.test(href)) open?.({ kind: "url", target: href });
        else if (href && !/^([a-z][a-z\d+.-]*:|#)/i.test(href))
          open?.({ kind: "path", target: href });
        return;
      }
      const cell = target.closest<HTMLElement>("[data-row]");
      // Clicks in the cell that is being edited place its cursor.
      if (!cell || cell === document.activeElement) return;
      event.preventDefault();
      startCell(view, cell);
    });
    frame.addEventListener("keydown", (event) => {
      const cell = (event.target as Element).closest<HTMLElement>("[data-row]");
      if (cell) onCellKey(view, cell, event);
    });
    frame.addEventListener("beforeinput", (event) => {
      if (view.state.readOnly || event.inputType.startsWith("history"))
        event.preventDefault();
    });
    frame.addEventListener("input", (event) => {
      const cell = (event.target as Element).closest<HTMLElement>("[data-row]");
      if (cell && !(event as InputEvent).isComposing) saveCell(view, cell);
    });
    frame.addEventListener("compositionend", (event) => {
      const cell = (event.target as Element).closest<HTMLElement>("[data-row]");
      if (cell) saveCell(view, cell);
    });
    frame.addEventListener("focusout", (event) => {
      const cell = (event.target as Element).closest<HTMLElement>("[data-row]");
      if (!cell) return;
      cell.removeAttribute("contenteditable");
      drawCell(cell, cell.textContent ?? "");
    });
    return frame;
  }
  /** Keeps the elements, and the cursor in a cell, while the text changes. */
  updateDOM(frame: HTMLElement) {
    const cells = this.cells();
    const old = shown.get(frame);
    if (
      !old ||
      old.align.join() !== this.table.align.join() ||
      old.text.split("\n").length !== this.table.text.split("\n").length
    )
      return false;
    shown.set(frame, this.table);
    for (const cell of frame.querySelectorAll<HTMLElement>("[data-row]")) {
      const { row, column } = placeOf(cell);
      const text = cells[row]?.[column]?.text ?? "";
      if (cell === document.activeElement) {
        // Spaces at the end are typed before the next word.
        if (cellSource(cell.textContent ?? "") === cellSource(text)) continue;
        cell.dataset.text = text;
        cell.textContent = text;
        putCaret(cell, text.length);
      } else if (cell.dataset.text !== text) drawCell(cell, text);
    }
    return true;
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
    // A table whose Markdown shows is text like any other.
    if (range.head >= table.from && range.head <= table.to) return false;
    const rows = doc.lineAt(table.to).number - doc.lineAt(table.from).number;
    if (focusTableCell(view, table.from, down ? 0 : rows - 1, 0)) return true;
    view.dispatch({
      selection: { anchor: down ? target.from : target.to },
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
