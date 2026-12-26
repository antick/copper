import { redo, undo } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import { afterEach, expect, it } from "vitest";
import {
  createCopperEditor,
  setCopperEditorCalculations,
  setCopperEditorReadOnly,
  syncCopperEditorDocument,
} from "@/features/editor/create-editor";

let view: EditorView;
afterEach(() => {
  view.destroy();
  document.body.replaceChildren();
});
function open(doc: string, calculate = true) {
  view = createCopperEditor({ parent: document.body, doc, calculate });
  view.dispatch({ selection: { anchor: doc.length } });
}
const text = () => view.state.doc.toString();
const offer = () => view.dom.querySelector(".cm-copper-offer");
const press = (key: string) =>
  view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
/** Changes the first `from` as if it was typed. */
function type(from: string, to: string) {
  const at = text().indexOf(from);
  view.dispatch({
    changes: { from: at, to: at + from.length, insert: to },
    userEvent: "input.type",
  });
}

it("adds an answer with Tab", () => {
  open("120 * 3 =");
  expect(offer()?.textContent).toBe(" 360");
  expect(view.dom.querySelector("[aria-live].cm-announced")).not.toBeNull();
  press("Tab");
  expect(text()).toBe("120 * 3 = 360");
  expect(view.state.selection.main.head).toBe(13);
  expect(offer()).toBeNull();
});

it("adds an answer with a click", () => {
  open("120 * 3 = ");
  offer()?.dispatchEvent(
    new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
  );
  expect(text()).toBe("120 * 3 = 360");
});

it("offers nothing away from the sum, in code or when it is read-only", () => {
  open("1 + 1 =\n");
  expect(offer()).toBeNull();
  press("Tab");
  expect(text()).toBe("1 + 1 =\n");
  view.dispatch({ selection: { anchor: 7 } });
  expect(offer()).not.toBeNull();
  setCopperEditorReadOnly(view, true);
  expect(offer()).toBeNull();
  view.destroy();
  open("```\n1 + 1 =");
  expect(offer()).toBeNull();
});

it("changes answers with their numbers, as one undo step", () => {
  open("Days = 3\nDays * 100 = 300\nDays * 2 = 6");
  type("3", "5");
  const after = "Days = 5\nDays * 100 = 500\nDays * 2 = 10";
  expect(text()).toBe(after);
  undo(view);
  expect(text()).toBe("Days = 3\nDays * 100 = 300\nDays * 2 = 6");
  redo(view);
  expect(text()).toBe(after);
});

it("follows a sum that was incomplete for a while", () => {
  open("120 * 3 = 360");
  type("3 =", " =");
  expect(text()).toBe("120 *  = 360");
  type("*  =", "* 4 =");
  expect(text()).toBe("120 * 4 = 480");
});

it("keeps an answer that the user wrote", () => {
  open("10 * 3 = 31");
  type("10", "20");
  expect(text()).toBe("20 * 3 = 31");
  view.destroy();
  open("10 * 3 = 30");
  type(" 30", " about 30");
  type("10", "20");
  expect(text()).toBe("20 * 3 = about 30");
});

it("leaves a file alone when it opens or changes outside the editor", () => {
  open("2 * 3 = 6");
  syncCopperEditorDocument(view, "2 * 4 = 6");
  expect(text()).toBe("2 * 4 = 6");
});

it("does nothing while it is off", () => {
  open("a = 2\na * 3 = 6\n1 + 1 =", false);
  expect(offer()).toBeNull();
  type("2", "4");
  expect(text()).toContain("a * 3 = 6");
  setCopperEditorCalculations(view, true);
  expect(offer()?.textContent).toBe(" 2");
});

it("offers a language for code without one", () => {
  open("```\ndef greet(name):\n    return name\n```\n");
  expect(offer()).toBeNull();
  view.dispatch({ selection: { anchor: 10 } });
  expect(offer()?.textContent).toBe("python");
  press("Tab");
  expect(text()).toMatch(/^```\n/);
  view.dispatch({ selection: { anchor: 3 } });
  press("Tab");
  expect(text()).toMatch(/^```python\n/);
  expect(offer()).toBeNull();
});
