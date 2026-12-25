import type { EditorView } from "@codemirror/view";
import { afterEach, expect, it } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import { renderDocument } from "@/reader/render";
import { wantsDropCap } from "../../../../shared/drop-cap";

let view: EditorView | undefined;
afterEach(() => {
  view?.dom.parentElement?.remove();
  view?.destroy();
});
const letter = (body: string, on = true) => {
  const parent = document.body.appendChild(document.createElement("div"));
  view = createCopperEditor({
    parent,
    doc: `---\ndropCap: ${on}\n---\n${body}`,
  });
  return view.dom.querySelector(".cm-copper-drop-cap")?.textContent;
};

it.each([
  ["Alfama is first.", "A"],
  ["# Title\n\nÉté at last", "É"],
  ["“Quoted” text", "Q"],
  ["**Bold** start", "B"],
])("draws the first letter of %j large", (body, expected) => {
  expect(letter(body)).toBe(expected);
});
it.each(["- a list", "1. a list", "![](x.png)", "", "> quote"])(
  "leaves %j as it is",
  (body) => {
    expect(letter(body)).toBeUndefined();
  },
);
it("needs the property", () => {
  expect(letter("Text", false)).toBeUndefined();
  expect(wantsDropCap("dropCap: true\n\nText")).toBe(false);
  expect(wantsDropCap("---\ndropCap: true\n---\n")).toBe(true);
});
it("shows in reading mode too", () => {
  const first = (body: string) =>
    renderDocument(body, { dropCap: true }).fragment.querySelector(".drop-cap")
      ?.textContent;
  expect(first("# T\n\nHello\n\nMore")).toBe("Hello");
  expect(first("- list\n\nHello")).toBeUndefined();
});
