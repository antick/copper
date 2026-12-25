import { RangeSetBuilder } from "@codemirror/state";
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
        update.focusChanged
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
