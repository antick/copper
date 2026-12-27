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
import { finishTodo } from "../../../../shared/note-todos";

class CheckboxWidget extends WidgetType {
  constructor(
    private readonly checked: boolean,
    private readonly label: string,
  ) {
    super();
  }
  eq(other: CheckboxWidget) {
    return this.checked === other.checked && this.label === other.label;
  }
  toDOM(view: EditorView) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = this.checked;
    input.className = "cm-copper-task";
    input.setAttribute("aria-label", this.label);
    input.addEventListener("mousedown", (event) => event.preventDefault());
    input.addEventListener("click", (event) => {
      event.preventDefault();
      if (view.state.readOnly) return;
      const pos = view.posAtDOM(input);
      const line = view.state.doc.lineAt(pos);
      const { next: again, done } = finishTodo(line.text);
      const next = this.checked
        ? line.text.replace("[x]", "[ ]").replace("[X]", "[ ]")
        : again
          ? `${again}\n${done}`
          : line.text.replace("[ ]", "[x]");
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: next },
      });
    });
    return input;
  }
  ignoreEvent() {
    return false;
  }
}

class BulletWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const bullet = document.createElement("span");
    bullet.className = "cm-copper-bullet";
    bullet.textContent = "•";
    return bullet;
  }
}

const bullet = Decoration.replace({ widget: new BulletWidget() });

/** Draws checkboxes and bullets. Their marks show while the cursor is in them. */
export const tasks = ViewPlugin.fromClass(
  class {
    decorations = Decoration.none;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        update.selectionSet ||
        update.focusChanged
      ) {
        this.decorations = build(update.view);
      }
    }
  },
  { decorations: (value) => value.decorations },
);

const LIST_MARK = /^(\s*)([-*+])[ \t]+(?:\[( |x|X)\](?=\s|$))?/;
const RULE = /^\s*([-*])(?:[ \t]*\1){2,}[ \t]*$/;

function build(view: EditorView) {
  const builder = new RangeSetBuilder<Decoration>();
  const { doc, selection } = view.state;
  const fences = fenceBlocksOf(view.state);
  const skip = frontmatterEnd(doc);
  const head = view.hasFocus ? selection.main.head : -1;
  for (const visible of view.visibleRanges) {
    const start = doc.lineAt(visible.from).number;
    const end = doc.lineAt(Math.max(visible.from, visible.to - 1)).number;
    for (let number = start; number <= end; number += 1) {
      const line = doc.line(number);
      const match = LIST_MARK.exec(line.text);
      if (
        !match ||
        line.from <= skip ||
        RULE.test(line.text) ||
        lineFenceRole(fences, number, doc.lines)
      )
        continue;
      const from = line.from + (match[1]?.length ?? 0);
      const to = line.from + match[0].length;
      const box = match[3];
      if (box === undefined) {
        if (head < from || head > from + 1) builder.add(from, from + 1, bullet);
        continue;
      }
      // With the cursor in the marks, only the brackets become the checkbox.
      builder.add(
        head >= from && head < to ? to - 3 : from,
        to,
        Decoration.replace({
          widget: new CheckboxWidget(
            box !== " ",
            line.text.slice(match[0].length).trim() || "Task",
          ),
        }),
      );
    }
  }
  return builder.finish();
}
