import { EditorSelection } from "@codemirror/state";
import { afterEach, describe, expect, it } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import {
  frontmatterCheck,
  frontmatterProblemOf,
} from "@/features/editor/extensions/frontmatter-errors";

const views: { destroy(): void }[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  document.body.replaceChildren();
});

function editor(doc: string, livePreviewEnabled = true) {
  const parent = document.createElement("div");
  document.body.append(parent);
  const view = createCopperEditor({ parent, doc, livePreviewEnabled });
  views.push(view);
  return view;
}

describe("frontmatter errors", () => {
  it("marks the error line, shows the reason and keeps the block visible", () => {
    const view = editor("---\ntitle: ok\ntitle: again\n---\n\n# Body\n");
    view.dispatch({ selection: EditorSelection.cursor(view.state.doc.length) });
    expect(view.dom.querySelector(".cm-copper-hidden-block")).toBeNull();
    const marked = view.dom.querySelector(".cm-copper-frontmatter-error-line");
    expect(marked).toHaveTextContent("title: again");
    expect(
      view.dom.querySelector(".cm-copper-frontmatter-error"),
    ).toHaveTextContent(
      "Invalid frontmatter on line 3: Map keys must be unique.",
    );
  });

  it("clears the error and hides valid frontmatter after the fix", () => {
    const view = editor("---\ntitle: ok\ntitle: again\n---\n\n# Body\n");
    const line = view.state.doc.line(3);
    view.dispatch({
      changes: { from: line.from, to: line.from + 5, insert: "other" },
      selection: EditorSelection.cursor(view.state.doc.length),
    });
    expect(frontmatterProblemOf(view.state)).toBeNull();
    expect(view.dom.querySelector(".cm-copper-frontmatter-error")).toBeNull();
    expect(view.dom.querySelector(".cm-copper-hidden-block")).not.toBeNull();
  });

  it("explains a missing closing line in source mode", () => {
    const view = editor("---\ntitle: ok\n\nBody\n", false);
    expect(
      view.dom.querySelector(".cm-copper-frontmatter-error"),
    ).toHaveTextContent(
      "Invalid frontmatter on line 1: The closing --- line is missing.",
    );
  });

  it("does not re-parse when only the body changes", () => {
    const view = editor("---\ntype: essay\n---\nBody\n");
    const before = view.state.field(frontmatterCheck);
    view.dispatch({ changes: { from: view.state.doc.length, insert: "more" } });
    expect(view.state.field(frontmatterCheck)).toBe(before);
  });
});
