import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import { renderDocument } from "@/reader/render";

let view: EditorView;
afterEach(() => view.destroy());

/** `|` marks the cursor, or both ends of a selection. */
function edit(marked: string) {
  view?.destroy();
  const anchor = marked.indexOf("|");
  const end = marked.lastIndexOf("|");
  view = createCopperEditor({
    parent: document.body,
    doc: marked.replaceAll("|", ""),
  });
  view.dispatch({
    selection: { anchor, head: end > anchor ? end - 1 : anchor },
  });
}
function shown() {
  const { from, to, empty } = view.state.selection.main;
  const text = view.state.doc.toString();
  const rest = empty ? "" : `${text.slice(from, to)}|`;
  return `${text.slice(0, from)}|${rest}${text.slice(to)}`;
}
/** Whether the editor used the key. */
const tab = (shiftKey = false) =>
  !view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey,
      bubbles: true,
      cancelable: true,
    }),
  );
/** How many levels all items are inside others, added up. */
function nested(marked: string) {
  const page = document.createElement("div");
  page.append(renderDocument(marked.replaceAll("|", "")).fragment);
  return [...page.querySelectorAll("li")].reduce(
    (sum, item) => sum + item.querySelectorAll("li").length,
    0,
  );
}

describe("Tab in lists", () => {
  it.each([
    ["1. a\n2. b|\n3. c", "1. a\n   1. b|\n2. c"],
    ["9. a\n10. b\n11. c|", "9. a\n10. b\n    1. c|"],
    ["1. a\n   1. b\n2. c|", "1. a\n   1. b\n   2. c|"],
    ["1. a\n- b|", "1. a\n   - b|"],
    ["- a\n- b|\n  - c\n\n  more", "- a\n  - b|\n    - c\n\n    more"],
    ["- a\n- |b\n- c|", "- a\n  - |b\n  - c|"],
    // The number after it gets shorter, and what is inside follows.
    ["8. a\n9. b|\n10. c\n    - d", "8. a\n   1. b|\n9. c\n   - d"],
  ])("nests %j where Markdown reads it as nested", (before, after) => {
    edit(before);
    expect(tab()).toBe(true);
    expect(shown()).toBe(after);
    expect(nested(after)).toBeGreaterThan(nested(before));
  });
  it("takes the items below along when an item moves out", () => {
    edit("1. a\n   1. b|\n   2. c\n2. d");
    tab(true);
    expect(shown()).toBe("1. a\n2. b|\n   1. c\n3. d");
  });
  it.each(["- a|\n- b", "|- a\n- b|", "text\n\n1. a|"])(
    "keeps the first item of a list in place: %j",
    (text) => {
      edit(text);
      expect(tab()).toBe(true);
      expect(shown()).toBe(text);
    },
  );
});

describe("Tab in quotes", () => {
  it.each([
    [
      "> [!note] Plan\n> - a\n> - b|\n>   more",
      "> [!note] Plan\n> - a\n>   - b|\n>     more",
    ],
    ["> 1. a\n> 2. b|\n> 3. c", "> 1. a\n>    1. b|\n> 2. c"],
    ["> > - a\n> > - b|", "> > - a\n> >   - b|"],
    [">- a\n>- b|", ">- a\n>   - b|"],
    ["- x\n  > - a\n  > - b|", "- x\n  > - a\n  >   - b|"],
  ])("moves the item in %j in and out", (before, after) => {
    edit(before);
    expect(tab()).toBe(true);
    expect(shown()).toBe(after);
    expect(nested(after)).toBeGreaterThan(nested(before));
    tab(true);
    expect(nested(shown())).toBe(nested(before));
  });
  it("keeps items inside and outside a quote apart", () => {
    edit("- a\n\n> - b|");
    expect(tab()).toBe(true);
    expect(shown()).toBe("- a\n\n> - b|");
    edit("|- a\n- b\n\n> 1. c\n> 2. d|");
    tab();
    expect(shown()).toBe("|- a\n- b\n\n> 1. c\n> 2. d|");
  });
  it("moves a quote along with the item around it", () => {
    edit("- a\n- |b\n  > - c\n  > - d|");
    tab();
    expect(shown()).toBe("- a\n  - |b\n    > - c\n    > - d|");
  });
  it("leaves quoted text and marks in code alone", () => {
    edit("> text|");
    expect(tab()).toBe(false);
    edit("> ```\n> - a|\n> ```");
    tab();
    expect(shown()).toBe("> ```\n>   - a|\n> ```");
    edit("```\n> - a|\n```");
    tab();
    expect(shown()).toBe("```\n  > - a|\n```");
  });
});

describe("Tab in other text", () => {
  it("never makes code of chosen paragraphs", () => {
    edit("|one\n\ntwo|");
    expect(tab()).toBe(false);
    expect(shown()).toBe("|one\n\ntwo|");
    edit("- a\n- |b\n\ntwo|");
    expect(tab()).toBe(true);
    expect(shown()).toBe("- a\n  - |b\n\ntwo|");
  });
  it("moves code by a step and keeps the marks around it", () => {
    edit("|```\n- a\n\nb\n```|");
    tab();
    expect(shown()).toBe("|```\n  - a\n\n  b\n```|");
    tab(true);
    tab(true);
    expect(shown()).toBe("|```\n- a\n\nb\n```|");
    // Code in a list item stays in the item.
    edit("- a\n  ```\n    b|\n  ```");
    tab(true);
    tab(true);
    expect(shown()).toBe("- a\n  ```\n  b|\n  ```");
  });
  it("moves a list in the properties of a note", () => {
    edit("---\ntags:\n- a|\n---\ntext");
    tab();
    expect(shown()).toBe("---\ntags:\n  - a|\n---\ntext");
    tab(true);
    expect(shown()).toBe("---\ntags:\n- a|\n---\ntext");
  });
});
