import { EditorSelection } from "@codemirror/state";
import { runScopeHandlers } from "@codemirror/view";
import { afterEach, expect, it } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import {
  applyMarkdownFormat,
  toggleLines,
} from "@/features/editor/markdown-format";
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

const select = (
  view: ReturnType<typeof editor>,
  ...ranges: [from: number, to: number][]
) =>
  view.dispatch({
    selection: EditorSelection.create(
      ranges.map(([from, to]) => EditorSelection.range(from, to)),
    ),
  });
const chosen = (view: ReturnType<typeof editor>) =>
  view.state.selection.ranges.map(({ from, to }) =>
    view.state.sliceDoc(from, to),
  );

it.each([
  ["bold", "**"],
  ["italic", "*"],
  ["strike", "~~"],
  ["highlight", "=="],
  ["code", "`"],
] as const)("puts %s on every selection and takes it away", (format, mark) => {
  const text = "cat dog cat dog cat";
  const view = editor(text);
  select(view, [0, 3], [8, 11], [16, 19]);
  applyMarkdownFormat(view, format);
  const cat = `${mark}cat${mark}`;
  expect(view.state.doc.toString()).toBe(`${cat} dog ${cat} dog ${cat}`);
  expect(chosen(view)).toEqual(["cat", "cat", "cat"]);
  applyMarkdownFormat(view, format);
  expect(view.state.doc.toString()).toBe(text);
  expect(chosen(view)).toEqual(["cat", "cat", "cat"]);
  press(view, "z");
  expect(view.state.doc.toString()).toBe(`${cat} dog ${cat} dog ${cat}`);
});

it("gives a mark to the selections that lack it first", () => {
  const view = editor("**cat** dog");
  select(view, [2, 5], [8, 11]);
  applyMarkdownFormat(view, "bold");
  expect(view.state.doc.toString()).toBe("**cat** **dog**");
  expect(chosen(view)).toEqual(["cat", "dog"]);
});

it("changes the lines of every cursor once", () => {
  const view = editor("one\ntwo\nthree\nfour");
  select(view, [0, 0], [2, 2], [8, 11], [16, 18]);
  toggleLines(view, "ordered");
  expect(view.state.doc.toString()).toBe("1. one\ntwo\n2. three\n3. four");
  expect(chosen(view)).toEqual(["", "", "thr", "ur"]);
  toggleLines(view, "ordered");
  expect(view.state.doc.toString()).toBe("one\ntwo\nthree\nfour");
  applyMarkdownFormat(view, "quote");
  expect(view.state.doc.toString()).toBe("> one\ntwo\n> three\n> four");
});

it("says how many cursors there are", () => {
  expect(noteCount("one two", "", 3)).toBe("3 cursors");
  expect(noteCount("one two", "one")).toBe("1 word selected");
});
