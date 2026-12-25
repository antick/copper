import {
  StateEffect,
  StateField,
  type Text,
  type TransactionSpec,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
} from "@codemirror/view";

export interface Rewrite {
  from: number;
  to: number;
  /** The text as it was sent. */
  original: string;
  /** Holds the controls, which React draws. */
  container: HTMLElement;
  /** Shows the original struck through beside its replacement. */
  proposed: boolean;
}

const openRewrite = StateEffect.define<Rewrite>();
const markProposed = StateEffect.define<boolean>();
const closeRewrite = StateEffect.define<null>();

class RewriteWidget extends WidgetType {
  constructor(private readonly container: HTMLElement) {
    super();
  }
  eq(other: RewriteWidget) {
    return other.container === this.container;
  }
  toDOM() {
    return this.container;
  }
  ignoreEvent() {
    return true;
  }
}

function decorations(rewrite: Rewrite, doc: Text): DecorationSet {
  return Decoration.set(
    [
      Decoration.mark({
        class: rewrite.proposed
          ? "cm-copper-rewrite-old"
          : "cm-copper-rewrite-target",
      }).range(rewrite.from, rewrite.to),
      Decoration.widget({
        widget: new RewriteWidget(rewrite.container),
        block: true,
        side: 1,
      }).range(doc.lineAt(rewrite.to).to),
    ],
    true,
  );
}

const rewriteField = StateField.define<{
  rewrite: Rewrite;
  decorations: DecorationSet;
} | null>({
  create: () => null,
  update(value, transaction) {
    let rewrite = value?.rewrite ?? null;
    if (rewrite && transaction.docChanged) {
      const from = transaction.changes.mapPos(rewrite.from, 1);
      const to = transaction.changes.mapPos(rewrite.to, -1);
      // A change to the passage itself makes the proposal out of date.
      rewrite =
        transaction.newDoc.sliceString(from, Math.max(from, to)) ===
        rewrite.original
          ? { ...rewrite, from, to }
          : null;
    }
    for (const effect of transaction.effects) {
      if (effect.is(openRewrite)) rewrite = effect.value;
      if (effect.is(closeRewrite)) rewrite = null;
      if (effect.is(markProposed) && rewrite)
        rewrite = { ...rewrite, proposed: effect.value };
    }
    if (rewrite === (value?.rewrite ?? null)) return value;
    return rewrite
      ? {
          rewrite,
          decorations: decorations(rewrite, transaction.newDoc),
        }
      : null;
  },
  provide: (field) =>
    EditorView.decorations.from(
      field,
      (value) => value?.decorations ?? Decoration.none,
    ),
});

export const rewriteOf = (view: EditorView): Rewrite | null =>
  view.state.field(rewriteField, false)?.rewrite ?? null;

/** Follows the open rewrite, which is null once it closes. */
export function rewrites(onChange: (rewrite: Rewrite | null) => void) {
  return [
    rewriteField,
    EditorView.updateListener.of((update) => {
      const before = update.startState.field(rewriteField, false)?.rewrite;
      const after = update.state.field(rewriteField, false)?.rewrite;
      if ((before ?? null) !== (after ?? null)) onChange(after ?? null);
    }),
  ];
}

/** Starts a rewrite of the selected text. False when nothing is selected. */
export function startRewrite(view: EditorView): boolean {
  const { from, to } = view.state.selection.main;
  const text = view.state.doc.sliceString(from, to);
  const start = from + (text.length - text.trimStart().length);
  const original = text.trim();
  if (!original || view.state.readOnly) return false;
  const end = start + original.length;
  view.dispatch({
    selection: { anchor: end },
    effects: [
      openRewrite.of({
        from: start,
        to: end,
        original,
        container: document.createElement("div"),
        proposed: false,
      }),
      EditorView.scrollIntoView(end, { y: "center" }),
    ],
  });
  return true;
}

export function showProposal(view: EditorView, proposed: boolean) {
  view.dispatch({ effects: markProposed.of(proposed) });
}

export function endRewrite(view: EditorView, text?: string) {
  const rewrite = rewriteOf(view);
  if (!rewrite) return;
  const change: TransactionSpec =
    text === undefined
      ? {}
      : {
          changes: { from: rewrite.from, to: rewrite.to, insert: text },
          selection: { anchor: rewrite.from + text.length },
          userEvent: "input.rewrite",
        };
  view.dispatch({ ...change, effects: closeRewrite.of(null) });
  view.focus();
}
