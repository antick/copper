import { type Range, RangeSet } from "@codemirror/state";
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
import { formatPropertyDate } from "@/lib/format-time";
import { parseTodo } from "../../../../shared/note-todos";

const WIKI_LINK = /(!?)\[\[([^[\]\n]+)\]\]/g;
const FIELD = /\[(due|priority)::[ \t]*([^\]]*)\]/gi;
const CODE = /(`+)(?!`).*?(?<!`)\1(?!`)/g;

class FieldWidget extends WidgetType {
  constructor(
    private readonly name: string,
    private readonly value: string,
  ) {
    super();
  }
  eq(other: FieldWidget) {
    return other.name === this.name && other.value === this.value;
  }
  toDOM() {
    const chip = document.createElement("span");
    chip.className = "cm-copper-field";
    chip.dataset.field = this.name;
    chip.dataset.value = this.value;
    chip.textContent =
      this.name === "due"
        ? formatPropertyDate(`${this.value}T00:00`)
        : `${this.value[0]?.toUpperCase()}${this.value.slice(1)}`;
    chip.title = this.name === "due" ? "Due date" : "Priority";
    return chip;
  }
}

const hidden = Decoration.replace({});

/**
 * Hides the brackets of wiki links and draws a to-do's date and priority as
 * labels. The line with the cursor shows everything as written.
 */
export const quietMarks = ViewPlugin.fromClass(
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
  const fences = fenceBlocksOf(view.state);
  const skip = frontmatterEnd(doc);
  const cursorLine = view.hasFocus ? doc.lineAt(selection.main.head).number : 0;
  const found: Range<Decoration>[] = [];
  for (const visible of view.visibleRanges) {
    const end = doc.lineAt(Math.max(visible.from, visible.to - 1)).number;
    for (
      let number = doc.lineAt(visible.from).number;
      number <= end;
      number += 1
    ) {
      const line = doc.line(number);
      if (
        number === cursorLine ||
        line.from <= skip ||
        !line.text.includes("[") ||
        lineFenceRole(fences, number, doc.lines)
      )
        continue;
      const code = [...line.text.matchAll(CODE)];
      const inCode = (at: number) =>
        code.some(
          (item) => at > item.index && at < item.index + item[0].length,
        );
      for (const match of line.text.matchAll(WIKI_LINK)) {
        if (match[1] || inCode(match.index)) continue;
        const inner = match[2] ?? "";
        const bar = inner.indexOf("|");
        const from = line.from + match.index;
        const to = from + match[0].length;
        // A label takes the place of the name it stands for.
        const shown = bar >= 0 && inner.slice(bar + 1).trim() ? bar + 1 : 0;
        found.push(
          hidden.range(from, from + 2 + shown),
          hidden.range(to - 2, to),
        );
      }
      if (!line.text.includes("::")) continue;
      const todo = parseTodo(line.text, number);
      if (!todo) continue;
      for (const match of line.text.matchAll(FIELD)) {
        const name = match[1]?.toLowerCase() ?? "";
        const value = name === "due" ? todo.due : todo.priority;
        // A date that does not exist stays visible, so it can be fixed.
        if (!value || value !== match[2]?.trim().toLowerCase()) continue;
        const from = line.from + match.index;
        found.push(
          Decoration.replace({ widget: new FieldWidget(name, value) }).range(
            from,
            from + match[0].length,
          ),
        );
      }
    }
  }
  return RangeSet.of(found, true);
}
