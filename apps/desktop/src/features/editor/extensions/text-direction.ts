import { type Range, RangeSet } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { readsRightToLeft } from "../../../../shared/text-direction";

const rightToLeft = Decoration.line({ attributes: { dir: "rtl" } });
const MARKS = /^\s*(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)*/;

function build(view: EditorView) {
  const found: Range<Decoration>[] = [];
  for (const visible of view.visibleRanges) {
    let line = view.state.doc.lineAt(visible.from);
    for (;;) {
      if (readsRightToLeft(line.text.replace(MARKS, "")))
        found.push(rightToLeft.range(line.from));
      if (line.to >= visible.to || line.number === view.state.doc.lines) break;
      line = view.state.doc.line(line.number + 1);
    }
  }
  return RangeSet.of(found);
}

/** Lines in Arabic, Hebrew or Persian read from right to left. */
export const textDirection = [
  EditorView.perLineTextDirection.of(true),
  ViewPlugin.fromClass(
    class {
      decorations;
      constructor(view: EditorView) {
        this.decorations = build(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged)
          this.decorations = build(update.view);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  ),
];
