import { EditorSelection } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";

describe("live preview markers", () => {
  it("hides heading hashes and frontmatter away from the cursor", () => {
    const parent = document.createElement("div");
    document.body.append(parent);
    const view = createCopperEditor({
      parent,
      doc: "---\ntype: essay\n---\n\n# Title\n\nmore",
    });
    expect(view.dom.querySelector(".cm-copper-hidden-block")).not.toBeNull();
    view.dispatch({
      selection: EditorSelection.cursor(view.state.doc.length),
    });
    const hidden = view.dom.querySelector(".cm-copper-hidden-mark");
    expect(hidden).not.toBeNull();
    expect(hidden).toHaveStyle({ width: "0px" });
    const hiddenBlock = view.dom.querySelector(".cm-copper-hidden-block");
    expect(hiddenBlock).not.toBeNull();
    expect((hiddenBlock as HTMLElement).offsetHeight).toBe(0);
    view.destroy();
    parent.remove();
  });

  it("shows every character of an address", () => {
    const parent = document.createElement("div");
    document.body.append(parent);
    const view = createCopperEditor({
      parent,
      doc: "\nA *b* [c](https://a.com/x_y_z) https://b.com/x_y_z",
    });
    expect(view.contentDOM.textContent).toBe(
      "A b [c](https://a.com/x_y_z) https://b.com/x_y_z",
    );
    view.destroy();
    parent.remove();
  });

  it.each([
    ["**https://a.com/x_y**", "https://a.com/x_y"],
    ["`https://a.com`", "https://a.com"],
    ["*see https://a.com/x*, then", "see https://a.com/x, then"],
    ["~~https://a.com~~.", "https://a.com."],
    ["(**https://a.com/x**)", "(https://a.com/x)"],
    ["~~**https://a.com/x**~~", "https://a.com/x"],
    ["**https://a.com/__main__**", "https://a.com/__main__"],
    // Without a mark before it, the end is part of the address.
    ["https://a.com/__main__", "https://a.com/__main__"],
    ["https://a.com/a_ https://b.com/b_", "https://a.com/a_ https://b.com/b_"],
    ["*b* https://a.com/a*", "b https://a.com/a*"],
  ])("hides the marks around the address in %s", (doc, shown) => {
    const parent = document.createElement("div");
    document.body.append(parent);
    const view = createCopperEditor({ parent, doc: `\n${doc}` });
    expect(view.contentDOM.textContent).toBe(shown);
    view.destroy();
    parent.remove();
  });

  it("keeps a heading's size right after the properties, and names tasks", () => {
    const parent = document.createElement("div");
    document.body.append(parent);
    const view = createCopperEditor({
      parent,
      doc: "---\ntype: essay\n---\n# Title\n\n- [ ] Buy milk\n",
    });
    expect(view.dom.querySelector(".cm-copper-h1")).toHaveTextContent("Title");
    expect(
      view.dom.querySelector('input[aria-label="Buy milk"]'),
    ).not.toBeNull();
    view.destroy();
    parent.remove();
  });
});
