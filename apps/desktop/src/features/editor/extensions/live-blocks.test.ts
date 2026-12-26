import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import { inlineFormulas } from "@/features/formulas/formula";

let view: EditorView | undefined;
afterEach(() => {
  view?.destroy();
  document.body.replaceChildren();
});
function edit(doc: string) {
  view = createCopperEditor({ parent: document.body, doc });
  return view;
}
const drawing = (editor: EditorView) =>
  editor.dom.querySelector<HTMLElement>(".cm-copper-drawing");

describe("formulas in a line", () => {
  it("reads formulas and leaves money and code alone", () => {
    const sources = (line: string) =>
      inlineFormulas(line).map(({ source }) => source);
    expect(sources("Area $\\pi r^2$ and $x$.")).toEqual(["\\pi r^2", "x"]);
    expect(sources("It costs $5 and $10")).toEqual([]);
    expect(sources("From $5 to 10$ or US$20 or $ 3 $")).toEqual(["5 to 10"]);
    expect(sources("`$x$` \\$y\\$ and $z\\$1$")).toEqual(["z\\$1"]);
    expect(sources("$$x$$")).toEqual([]);
  });

  it("draws a formula and shows its source under the cursor", async () => {
    const editor = edit("Start\n\nArea $x^2$ here");
    await vi.waitFor(() =>
      expect(
        editor.dom.querySelector(".cm-copper-formula .katex"),
      ).toBeTruthy(),
    );
    editor.focus();
    editor.dispatch({ selection: { anchor: 13 } });
    expect(editor.dom.querySelector(".cm-copper-formula")).toBeNull();
    expect(editor.dom.textContent).toContain("$x^2$");
  });
});

describe("drawn blocks", () => {
  it("draws a formula block, opens it on click and keeps the drawing", async () => {
    const editor = edit("Start\n\n$$\nx^2\n$$\n\nEnd");
    await vi.waitFor(() =>
      expect(drawing(editor)?.querySelector(".katex")).toBeTruthy(),
    );
    expect(editor.dom.textContent).not.toContain("$$");
    drawing(editor)?.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    expect(editor.state.selection.main.head).toBe(10);
    expect(editor.dom.textContent).toContain("$$");
    await vi.waitFor(() =>
      expect(drawing(editor)?.querySelector(".katex")).toBeTruthy(),
    );
    editor.dispatch({ changes: { from: 13, insert: " + \\frac{" } });
    await vi.waitFor(() =>
      expect(drawing(editor)?.querySelector<HTMLElement>("p")?.hidden).toBe(
        false,
      ),
    );
    expect(drawing(editor)?.textContent).toMatch(/Can’t draw this formula/);
    expect(drawing(editor)?.querySelector(".katex")).toBeTruthy();
    expect(editor.state.doc.toString()).toContain("x^2 + \\frac{");
  });

  it("draws diagrams and says what is wrong with one", async () => {
    const editor = edit(
      "Start\n\n```mermaid\nflowchart LR\nA-->B\n```\n\n~~~mermaid\nflowchart LR\n A-->\n~~~\n",
    );
    await vi.waitFor(() =>
      expect(drawing(editor)?.querySelector("img")?.src).toMatch(
        /^data:image\/svg/,
      ),
    );
    const problems = [
      ...editor.dom.querySelectorAll<HTMLElement>(".cm-copper-drawing p"),
    ];
    await vi.waitFor(() =>
      expect(problems.at(-1)?.textContent).toMatch(/diagram. Line 2/),
    );
    expect(problems[0]?.hidden).toBe(true);
  });

  it("leaves formulas in code, properties and open blocks as text", () => {
    const editor = edit(
      "---\ncost: $x$\n---\nStart\n\n```\n$$\nx\n$$\n```\n\n$$\nnever closed\n",
    );
    expect(drawing(editor)).toBeNull();
    expect(editor.dom.querySelector(".cm-copper-formula")).toBeNull();
  });
});
