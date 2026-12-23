import { type EditorState, StateField } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import {
  type FrontmatterProblem,
  findFrontmatterProblem,
} from "@/features/editor/frontmatter-problem";

interface FrontmatterCheck {
  problem: FrontmatterProblem | null;
  /** Edits before this offset can change the result. */
  reach: number;
}

function check(state: EditorState): FrontmatterCheck {
  const doc = state.doc;
  if (!doc.sliceString(0, 3).startsWith("---")) {
    return { problem: null, reach: 3 };
  }
  // Same block rule as findFrontmatterProblem, read line by line so only the
  // frontmatter is copied out of the document.
  for (let number = 2; number <= doc.lines; number += 1) {
    const line = doc.line(number);
    if (line.text.startsWith("---")) {
      return {
        problem: findFrontmatterProblem(doc.sliceString(0, line.to)),
        reach: line.to,
      };
    }
  }
  return {
    problem: { line: 1, reason: "The closing --- line is missing." },
    reach: doc.length,
  };
}

/** The current frontmatter problem, or null when it parses. */
export const frontmatterCheck = StateField.define<FrontmatterCheck>({
  create: check,
  update(value, tr) {
    if (!tr.docChanged) return value;
    return tr.changes.touchesRange(0, value.reach) ? check(tr.state) : value;
  },
});

export function frontmatterProblemOf(
  state: EditorState,
): FrontmatterProblem | null {
  return state.field(frontmatterCheck, false)?.problem ?? null;
}

class FrontmatterErrorWidget extends WidgetType {
  constructor(private readonly problem: FrontmatterProblem) {
    super();
  }

  toDOM() {
    const el = document.createElement("div");
    el.className = "cm-copper-frontmatter-error";
    el.textContent = `Invalid frontmatter on line ${this.problem.line}: ${this.problem.reason}`;
    return el;
  }

  eq(other: FrontmatterErrorWidget) {
    return (
      other.problem.line === this.problem.line &&
      other.problem.reason === this.problem.reason
    );
  }

  ignoreEvent() {
    return false;
  }
}

const errorLine = Decoration.line({
  class: "cm-copper-frontmatter-error-line",
});

const frontmatterErrorDecorations = EditorView.decorations.compute(
  [frontmatterCheck],
  (state) => {
    const problem = frontmatterProblemOf(state);
    if (!problem) return Decoration.none;
    const line = state.doc.line(Math.min(problem.line, state.doc.lines));
    return Decoration.set([
      errorLine.range(line.from),
      Decoration.widget({
        widget: new FrontmatterErrorWidget(problem),
        block: true,
        side: 1,
      }).range(line.to),
    ]);
  },
);

/**
 * Marks invalid frontmatter in place, in live preview and source mode. Live
 * preview reads `frontmatterProblemOf` to keep a broken block visible.
 */
export function frontmatterErrors() {
  return [frontmatterCheck, frontmatterErrorDecorations];
}
