import {
  foldEffect,
  foldedRanges,
  foldService,
  unfoldEffect,
} from "@codemirror/language";
import { type EditorState, RangeSetBuilder } from "@codemirror/state";
import {
  Decoration,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import {
  fenceBlocksOf,
  lineFenceRole,
} from "@/features/editor/extensions/fence-blocks";
import { frontmatterEnd } from "@/features/editor/extensions/live-preview-decorations";
import { shouldLimitDecorations } from "@/features/editor/extensions/performance-mode";
import { type CalloutHead, calloutHead } from "../../../../shared/callout";

const QUOTE = /^ {0,3}>[ \t]?/;
/** How far above the screen to look for the start of a long quote. */
const LOOK_BACK = 200;

/** Where a callout that can close folds: after its title, to its last line. */
export function calloutFold(
  state: EditorState,
  from: number,
): { from: number; to: number; closed: boolean } | null {
  const { doc } = state;
  const line = doc.lineAt(from);
  const mark = QUOTE.exec(line.text)?.[0].length;
  if (mark === undefined) return null;
  // An example in a code block is not a callout.
  if (lineFenceRole(fenceBlocksOf(state), line.number, doc.lines)) return null;
  if (line.number > 1 && QUOTE.test(doc.line(line.number - 1).text))
    return null;
  const { fold } = calloutHead(line.text.slice(mark).trimEnd()) ?? {};
  if (!fold) return null;
  let last = line.number;
  while (last < doc.lines && QUOTE.test(doc.line(last + 1).text)) last += 1;
  return last > line.number
    ? { from: line.to, to: doc.line(last).to, closed: fold === "-" }
    : null;
}

/** Closes and opens callouts such as `> [!note]-`. */
export const foldingCallouts = [
  foldService.of((state, from) => calloutFold(state, from)),
  ViewPlugin.define((view) => {
    const timer = window.setTimeout(() => {
      const effects = [];
      for (let number = 1; number <= view.state.doc.lines; number += 1) {
        const line = view.state.doc.line(number);
        if (!line.text.startsWith(">")) continue;
        const range = calloutFold(view.state, line.from);
        if (range?.closed) effects.push(foldEffect.of(range));
      }
      if (effects.length) view.dispatch({ effects });
    });
    return { destroy: () => window.clearTimeout(timer) };
  }),
];

class FoldArrow extends WidgetType {
  constructor(private readonly open: boolean) {
    super();
  }
  eq(other: FoldArrow) {
    return other.open === this.open;
  }
  toDOM(view: EditorView) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cm-copper-callout-arrow";
    button.textContent = "›";
    button.setAttribute("aria-expanded", String(this.open));
    button.setAttribute("aria-label", this.open ? "Close" : "Open");
    button.onmousedown = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const range = calloutFold(view.state, view.posAtDOM(button));
      if (range)
        view.dispatch({
          effects: (this.open ? foldEffect : unfoldEffect).of(range),
        });
    };
    return button;
  }
  ignoreEvent() {
    return true;
  }
}

class CalloutTitle extends WidgetType {
  constructor(private readonly title: string) {
    super();
  }
  eq(other: CalloutTitle) {
    return other.title === this.title;
  }
  toDOM() {
    const title = document.createElement("span");
    title.textContent = this.title;
    return title;
  }
}

const hidden = Decoration.replace({});

/**
 * Styles quotes and callouts line by line. The text stays in place, so the
 * cursor can go anywhere, and a line shows its marks while the cursor is on it.
 */
export const quotes = ViewPlugin.fromClass(
  class {
    decorations = Decoration.none;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        update.focusChanged ||
        foldedRanges(update.startState) !== foldedRanges(update.state)
      )
        this.decorations = build(update.view);
    }
  },
  { decorations: (value) => value.decorations },
);

function build(view: EditorView) {
  const { doc, selection } = view.state;
  if (shouldLimitDecorations(view.state)) return Decoration.none;
  const builder = new RangeSetBuilder<Decoration>();
  const fences = fenceBlocksOf(view.state);
  const skip = frontmatterEnd(doc);
  const cursorLine = view.hasFocus ? doc.lineAt(selection.main.head).number : 0;
  const quoted = (number: number) => {
    if (number < 1 || number > doc.lines) return null;
    const line = doc.line(number);
    if (line.from <= skip || lineFenceRole(fences, number, doc.lines))
      return null;
    return QUOTE.exec(line.text)?.[0].length ?? null;
  };
  let done = 0;
  for (const visible of view.visibleRanges) {
    const end = doc.lineAt(Math.max(visible.from, visible.to - 1)).number;
    let number = Math.max(doc.lineAt(visible.from).number, done + 1);
    if (quoted(number) !== null) {
      const limit = Math.max(done + 1, number - LOOK_BACK);
      while (number > limit && quoted(number - 1) !== null) number -= 1;
    }
    let head: CalloutHead | null = null;
    let inside = false;
    for (; number <= end; number += 1) {
      done = number;
      const mark = quoted(number);
      if (mark === null) {
        inside = false;
        continue;
      }
      const line = doc.line(number);
      const first = !inside;
      if (first) head = calloutHead(line.text.slice(mark).trimEnd());
      inside = true;
      const last = quoted(number + 1) === null;
      builder.add(
        line.from,
        line.from,
        Decoration.line({
          class: [
            head ? "cm-copper-callout" : "cm-copper-quote",
            first ? "cm-copper-quote-first" : "",
            last ? "cm-copper-quote-last" : "",
            first && head ? "cm-copper-callout-title" : "",
          ]
            .filter(Boolean)
            .join(" "),
          attributes: head ? { "data-tone": head.tone } : {},
        }),
      );
      const range = first && head?.fold && calloutFold(view.state, line.from);
      if (range) {
        let closed = false;
        foldedRanges(view.state).between(range.from, range.from, () => {
          closed = true;
        });
        builder.add(
          line.from,
          line.from,
          Decoration.widget({ widget: new FoldArrow(!closed), side: -1 }),
        );
      }
      if (number === cursorLine) continue;
      if (first && head) {
        const from = line.from + mark;
        const written = line.text.slice(mark + head.markLength).trim();
        builder.add(line.from, from, hidden);
        builder.add(
          from,
          from + head.markLength,
          written
            ? hidden
            : Decoration.replace({ widget: new CalloutTitle(head.title) }),
        );
      } else builder.add(line.from, line.from + mark, hidden);
    }
  }
  return builder.finish();
}
