import { syntaxTree } from "@codemirror/language";
import { RangeSetBuilder } from "@codemirror/state";
import {
  Decoration,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import { isColorText } from "../../../../shared/color-text";

class Swatch extends WidgetType {
  constructor(private readonly color: string) {
    super();
  }
  eq(other: Swatch) {
    return other.color === this.color;
  }
  toDOM() {
    const dom = document.createElement("span");
    dom.className = "cm-copper-swatch";
    dom.style.background = this.color;
    dom.setAttribute("aria-hidden", "true");
    return dom;
  }
}

function build(view: EditorView) {
  const builder = new RangeSetBuilder<Decoration>();
  for (const { from, to } of view.visibleRanges)
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        if (node.name !== "InlineCode") return;
        const text = view.state
          .sliceDoc(node.from, node.to)
          .replace(/^`+|`+$/g, "");
        if (isColorText(text))
          builder.add(
            node.from,
            node.from,
            Decoration.widget({ widget: new Swatch(text.trim()), side: -1 }),
          );
      },
    });
  return builder.finish();
}

/** Shows the color that inline code such as `#8c4a2f` names. */
export const colorSwatches = ViewPlugin.fromClass(
  class {
    decorations;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      )
        this.decorations = build(update.view);
    }
  },
  { decorations: (value) => value.decorations },
);
