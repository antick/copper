import {
  ChangeSet,
  type EditorState,
  EditorState as State,
  StateEffect,
  StateField,
  type Transaction,
  type TransactionSpec,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
} from "@codemirror/view";
import { shouldLimitDecorations } from "@/features/editor/extensions/performance-mode";
import { findBoards } from "../../../../shared/task-board";

export interface EditorBoard {
  /** From the first comment to the end of the last one. */
  from: number;
  to: number;
  /** The Markdown between the comments. */
  text: string;
  /** Holds the board, which React draws. Its identity is the board's. */
  container: HTMLElement;
  /** Shows the Markdown instead of the board. */
  source: boolean;
}

const showSource = StateEffect.define<{
  container: HTMLElement;
  source: boolean;
}>();

class BoardWidget extends WidgetType {
  constructor(private readonly container: HTMLElement) {
    super();
  }
  eq(other: BoardWidget) {
    return other.container === this.container;
  }
  toDOM() {
    return this.container;
  }
  ignoreEvent() {
    return true;
  }
}

function readBoards(
  state: EditorState,
  known: (from: number) => EditorBoard | undefined,
): EditorBoard[] {
  const { doc } = state;
  if (shouldLimitDecorations(state)) return [];
  return findBoards(doc.iterLines()).map(({ start, end }) => {
    const { from } = doc.line(start + 1);
    const { to } = doc.line(end + 1);
    const old = known(from);
    return {
      from,
      to,
      text:
        end > start + 1
          ? doc.sliceString(doc.line(start + 2).from, doc.line(end).to)
          : "",
      container: old?.container ?? document.createElement("div"),
      source: old?.source ?? false,
    };
  });
}

function decorate(boards: readonly EditorBoard[]): DecorationSet {
  return Decoration.set(
    boards.map((board) => {
      const widget = new BoardWidget(board.container);
      return board.source
        ? Decoration.widget({ widget, block: true, side: -1 }).range(board.from)
        : Decoration.replace({ widget, block: true }).range(
            board.from,
            board.to,
          );
    }),
  );
}

interface BoardsValue {
  boards: EditorBoard[];
  decorations: DecorationSet;
}
const boardsValue = (boards: EditorBoard[]): BoardsValue => ({
  boards,
  decorations: decorate(boards),
});

const boardsField = StateField.define<BoardsValue>({
  create: (state) => boardsValue(readBoards(state, () => undefined)),
  update(value, transaction) {
    let { boards } = value;
    if (transaction.docChanged) {
      const old = new Map(
        boards.map((board) => [
          transaction.changes.mapPos(board.from, 1),
          board,
        ]),
      );
      const next = readBoards(transaction.state, (from) => old.get(from));
      if (next.length || boards.length) boards = next;
    }
    for (const effect of transaction.effects)
      if (effect.is(showSource))
        boards = boards.map((board) =>
          board.container === effect.value.container
            ? { ...board, source: effect.value.source }
            : board,
        );
    return boards === value.boards ? value : boardsValue(boards);
  },
  provide: (field) => [
    EditorView.decorations.from(field, (value) => value.decorations),
    EditorView.atomicRanges.of(
      (view) => view.state.field(field, false)?.decorations ?? Decoration.none,
    ),
  ],
});

export const boardsOf = (state: EditorState): readonly EditorBoard[] =>
  state.field(boardsField, false)?.boards ?? [];

/** The boards that hide their Markdown. Each one acts as a single block. */
export const drawnBoards = (state: EditorState): readonly EditorBoard[] =>
  boardsOf(state).filter((board) => !board.source);

const EDITS = ["input", "delete", "move"];

/**
 * Keeps other text off the lines of a drawn board's comments, where it would
 * turn the board back into Markdown. Text written beside a board gets a line
 * of its own, and a delete doesn't join a line to a board.
 */
function keepBesideBoards(
  transaction: Transaction,
): TransactionSpec | readonly TransactionSpec[] {
  if (
    !transaction.docChanged ||
    !EDITS.some((event) => transaction.isUserEvent(event))
  )
    return transaction;
  const boards = drawnBoards(transaction.startState);
  if (!boards.length) return transaction;
  const { changes, newDoc, startState } = transaction;
  const breaks = new Set<number>();
  for (const { from, to } of boards) {
    let edited = false;
    changes.iterChangedRanges((start, end) => {
      if (start < to && end > from) edited = true;
    });
    if (edited) continue;
    const start = changes.mapPos(from, 1);
    const end = changes.mapPos(to, -1);
    if (newDoc.lineAt(start).from < start) breaks.add(start);
    if (newDoc.lineAt(end).to > end) breaks.add(end);
  }
  if (!breaks.size) return transaction;
  const added = [...breaks]
    .sort((a, b) => a - b)
    .map((from) => ({ from, insert: "\n" }));
  if (transaction.isUserEvent("delete")) {
    const kept = changes.compose(ChangeSet.of(added, newDoc.length));
    // Only the line break beside the board was deleted, so nothing changes.
    if (kept.apply(startState.doc).eq(startState.doc)) return [];
  }
  return [transaction, { changes: added, sequential: true }];
}

/** Shows task boards in place of their Markdown and reports each change. */
export function taskBoards(
  onChange?: (boards: readonly EditorBoard[]) => void,
) {
  return [
    boardsField,
    State.transactionFilter.of(keepBesideBoards),
    EditorView.updateListener.of((update) => {
      const before = update.startState.field(boardsField, false);
      const after = update.state.field(boardsField, false);
      if (before !== after) onChange?.(after?.boards ?? []);
    }),
  ];
}

const current = (view: EditorView, container: HTMLElement) =>
  boardsOf(view.state).find((board) => board.container === container);

/** Writes new Markdown between a board's comments, as one undo step. */
export function writeBoardText(
  view: EditorView,
  container: HTMLElement,
  text: string,
) {
  const board = current(view, container);
  if (!board || view.state.readOnly || text === board.text) return;
  const { doc } = view.state;
  const from = doc.lineAt(board.from).to;
  const to = doc.lineAt(board.to).from;
  view.dispatch({
    changes: { from, to, insert: `\n${text}${text ? "\n" : ""}` },
    userEvent: "board.edit",
  });
}

export function showBoardSource(
  view: EditorView,
  container: HTMLElement,
  source: boolean,
) {
  const board = current(view, container);
  if (!board) return;
  view.dispatch({
    effects: showSource.of({ container, source }),
    // The cursor never stays inside a hidden range.
    selection: {
      anchor: source
        ? view.state.doc.lineAt(board.from).to
        : Math.min(board.to + 1, view.state.doc.length),
    },
  });
  view.focus();
}

export function removeBoard(view: EditorView, container: HTMLElement) {
  const board = current(view, container);
  if (!board || view.state.readOnly) return;
  view.dispatch({
    changes: {
      from: board.from,
      to: Math.min(board.to + 1, view.state.doc.length),
    },
    userEvent: "delete.board",
  });
  view.focus();
}
