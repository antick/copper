/** Shows only one part of a note: a section, a list item or chosen lines. */
import {
  EditorSelection,
  EditorState,
  type Extension,
  StateEffect,
  StateField,
  type Text,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  type Panel,
  showPanel,
} from "@codemirror/view";
import { headingSection } from "@/features/editor/extensions/block-move";
import {
  headingAt,
  noteHeadings,
} from "@/features/editor/extensions/note-headings";
import { selectedLinesOf } from "@/features/editor/selected-lines";
import { currentBlock } from "@/features/editor/text-commands";

export interface FocusRange {
  from: number;
  to: number;
  /** Sections lead back through the ones around them. */
  kind: "section" | "lines";
}

export const setFocusRange = StateEffect.define<FocusRange | null>();

export const focusRange = StateField.define<FocusRange | null>({
  create: () => null,
  update(value, transaction) {
    for (const effect of transaction.effects)
      if (effect.is(setFocusRange)) return effect.value;
    if (!value || !transaction.docChanged) return value;
    // Text written at the edges belongs to the part on screen.
    const from = transaction.changes.mapPos(value.from, -1);
    const to = transaction.changes.mapPos(value.to, 1);
    return to > from ? { ...value, from, to } : null;
  },
  provide: (field) => [
    EditorView.decorations.compute([field, "doc"], (state) =>
      hidden(state, state.field(field)),
    ),
    showPanel.from(field, (range) => (range ? focusPanel : null)),
  ],
});

function hidden(state: EditorState, range: FocusRange | null): DecorationSet {
  if (!range) return Decoration.none;
  const hide = Decoration.replace({ block: true });
  return Decoration.set([
    ...(range.from > 0 ? [hide.range(0, range.from - 1)] : []),
    ...(range.to < state.doc.length
      ? [hide.range(range.to + 1, state.doc.length)]
      : []),
  ]);
}

/** The cursor stays in the part on screen, also after Select all. */
const staysInside = EditorState.transactionFilter.of((transaction) => {
  const range = transaction.state.field(focusRange, false);
  if (!range || !transaction.selection) return transaction;
  const inside = (position: number) =>
    Math.min(range.to, Math.max(range.from, position));
  if (
    transaction.newSelection.ranges.every(
      ({ anchor, head }) => inside(anchor) === anchor && inside(head) === head,
    )
  )
    return transaction;
  // A jump from outside, such as to a search result, shows the note again.
  if (
    !transaction.isUserEvent("select") &&
    !transaction.docChanged &&
    transaction.newSelection.main.empty
  )
    return [transaction, { effects: setFocusRange.of(null) }];
  return [
    transaction,
    {
      selection: EditorSelection.create(
        transaction.newSelection.ranges.map(({ anchor, head }) =>
          EditorSelection.range(inside(anchor), inside(head)),
        ),
        transaction.newSelection.mainIndex,
      ),
      sequential: true,
    },
  ];
});

/**
 * Deleting and moving lines can reach past the part on screen. Nobody sees
 * that text change, so it stays. Moving a section away takes all of it.
 */
const keepsHidden = EditorState.transactionFilter.of((transaction) => {
  const range = transaction.startState.field(focusRange, false);
  if (!range || !transaction.docChanged) return transaction;
  const deletes =
    transaction.isUserEvent("delete") &&
    !transaction.isUserEvent("delete.move");
  if (!deletes && !transaction.isUserEvent("move")) return transaction;
  const { from: first, to: last } = range;
  const kept: { from: number; to: number; insert: Text }[] = [];
  let reaches = false;
  transaction.changes.iterChanges((from, to, _from, _to, insert) => {
    if (from < first || to > last) reaches = true;
    const start = Math.max(first, from);
    const end = Math.min(last, to);
    if (start < end || (start === end && from === to))
      kept.push({ from: start, to: end, insert });
  });
  if (!reaches) return transaction;
  if (!deletes || !kept.length) return [];
  const changes = transaction.startState.changes(kept);
  return {
    changes,
    selection: transaction.startState.selection.map(changes),
    scrollIntoView: true,
    userEvent: "delete",
  };
});

function show(view: EditorView, range: FocusRange | null) {
  const { head } = view.state.selection.main;
  view.dispatch({
    effects: [
      setFocusRange.of(range),
      EditorView.scrollIntoView(
        range ? Math.max(range.from, Math.min(range.to, head)) : head,
        { y: range ? "nearest" : "center" },
      ),
    ],
    ...(range && (head < range.from || head > range.to)
      ? { selection: { anchor: range.from } }
      : {}),
  });
  view.focus();
}

/** Zooms into the section of the cursor, or into its list item. */
export function zoomIn(view: EditorView): boolean {
  const { state } = view;
  const { head } = state.selection.main;
  const line = state.doc.lineAt(head);
  const now = state.field(focusRange, false);
  const item = /^\s*(?:[-*+]|\d+[.)])\s/.test(line.text)
    ? currentBlock(state)
    : undefined;
  const heading = headingAt(noteHeadings(state), line.to);
  const section = heading && headingSection(state, heading.from);
  const next = item ?? section;
  if (!next || (now && now.from === next.from && now.to === next.to))
    return false;
  show(view, { ...next, kind: "section" });
  return true;
}

/** Zooms into the section that starts at a heading. */
export function zoomToHeading(view: EditorView, from: number) {
  const section = headingSection(view.state, from);
  if (section) show(view, { ...section, kind: "section" });
}

/** Shows only the selected lines. */
export function narrowToSelection(view: EditorView): boolean {
  const { main } = view.state.selection;
  if (main.empty) return zoomIn(view);
  const { first, last } = selectedLinesOf(view.state, main);
  show(view, { from: first.from, to: last.to, kind: "lines" });
  return true;
}

export function showWholeNote(view: EditorView): boolean {
  if (!view.state.field(focusRange, false)) return false;
  show(view, null);
  return true;
}

function focusPanel(view: EditorView): Panel {
  const dom = document.createElement("nav");
  dom.className = "cm-copper-focus-range";
  dom.setAttribute("aria-label", "Part of the note");
  const draw = () => {
    const range = view.state.field(focusRange, false);
    if (!range) return;
    const button = (label: string, run: () => void) => {
      const element = document.createElement("button");
      element.type = "button";
      element.textContent = label;
      element.onclick = run;
      return element;
    };
    const parts: Node[] = [button("Whole note", () => show(view, null))];
    if (range.kind === "section") {
      // Headings above this part that hold it, from the widest one in.
      const path: { from: number; level: number; label: string }[] = [];
      for (const heading of noteHeadings(view.state)) {
        if (heading.from > range.from) break;
        while (path.length && path[path.length - 1].level >= heading.level)
          path.pop();
        path.push(heading);
      }
      for (const { from, label } of path)
        parts.push(
          document.createTextNode(" › "),
          from === range.from
            ? document.createTextNode(label)
            : button(label, () => zoomToHeading(view, from)),
        );
    } else {
      const { doc } = view.state;
      const first = doc.lineAt(range.from).number;
      const last = doc.lineAt(range.to).number;
      parts.push(
        document.createTextNode(
          first === last ? ` › Line ${first}` : ` › Lines ${first} to ${last}`,
        ),
      );
    }
    dom.replaceChildren(...parts);
  };
  draw();
  return {
    dom,
    top: true,
    update(update) {
      if (
        update.docChanged ||
        update.startState.field(focusRange, false) !==
          update.state.field(focusRange, false)
      )
        draw();
    },
  };
}

const theme = EditorView.baseTheme({
  ".cm-copper-focus-range": {
    padding: "6px 14px",
    color: "var(--text-tertiary)",
    fontSize: "12px",
    fontFamily: "var(--font-sans, inherit)",
  },
  ".cm-copper-focus-range button": {
    color: "var(--accent)",
  },
  ".cm-copper-focus-range button:hover": {
    textDecoration: "underline",
  },
});

export const partOfNote: Extension = [
  focusRange,
  staysInside,
  keepsHidden,
  theme,
];
