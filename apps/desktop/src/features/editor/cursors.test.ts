import { EditorSelection } from "@codemirror/state";
import { runScopeHandlers } from "@codemirror/view";
import { afterEach, expect, it } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import { noteCount } from "@/features/editor/note-count";

const views: ReturnType<typeof createCopperEditor>[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
});
function editor(doc: string) {
  const parent = document.body.appendChild(document.createElement("div"));
  const view = createCopperEditor({ parent, doc });
  views.push(view);
  return view;
}
const press = (view: ReturnType<typeof editor>, key: string, more = {}) =>
  runScopeHandlers(
    view,
    new KeyboardEvent("keydown", { key, ctrlKey: true, ...more }),
    "editor",
  );

it("types at several cursors at once and undoes it in one step", () => {
  const view = editor("one\ntwo\n");
  view.dispatch({
    selection: EditorSelection.create([
      EditorSelection.cursor(3),
      EditorSelection.cursor(7),
    ]),
  });
  expect(view.state.selection.ranges).toHaveLength(2);
  view.dispatch(view.state.replaceSelection("!"), {
    userEvent: "input.type",
  });
  expect(view.state.doc.toString()).toBe("one!\ntwo!\n");
  press(view, "z");
  expect(view.state.doc.toString()).toBe("one\ntwo\n");
});

it("selects the next match of a word, and Escape leaves one cursor", () => {
  const view = editor("cat dog cat");
  view.dispatch({ selection: { anchor: 0, head: 3 } });
  press(view, "d");
  expect(view.state.selection.ranges.map(({ from, to }) => [from, to])).toEqual(
    [
      [0, 3],
      [8, 11],
    ],
  );
  runScopeHandlers(
    view,
    new KeyboardEvent("keydown", { key: "Escape" }),
    "editor",
  );
  expect(view.state.selection.ranges).toHaveLength(1);
});

it("says how many cursors there are", () => {
  expect(noteCount("one two", "", 3)).toBe("3 cursors");
  expect(noteCount("one two", "one")).toBe("1 word selected");
});
