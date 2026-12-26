import { currentCompletions, startCompletion } from "@codemirror/autocomplete";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import { insertFootnote } from "@/features/editor/extensions/footnotes";
import { inFormula } from "@/features/editor/extensions/formula-completions";
import { renderDocument } from "@/reader/render";

let view: EditorView | undefined;
afterEach(() => {
  view?.destroy();
  document.body.replaceChildren();
});
function edit(marked: string, options = {}) {
  const at = marked.indexOf("¦");
  const end = marked.lastIndexOf("¦");
  view = createCopperEditor({
    parent: document.body,
    doc: marked.replaceAll("¦", ""),
    ...options,
  });
  view.dispatch({
    selection: {
      anchor: Math.max(0, at),
      head: end > at ? end - 1 : Math.max(0, at),
    },
  });
  view.focus();
  return view;
}
/** The note with its cursor or selection marked. */
function marked(editor: EditorView) {
  const text = editor.state.doc.toString();
  const { from, to } = editor.state.selection.main;
  return from === to
    ? `${text.slice(0, from)}¦${text.slice(from)}`
    : `${text.slice(0, from)}¦${text.slice(from, to)}¦${text.slice(to)}`;
}
function type(editor: EditorView, text: string) {
  for (const letter of text) {
    const { from, to } = editor.state.selection.main;
    const handled = editor.state
      .facet(EditorView.inputHandler)
      .some((handler) =>
        handler(editor, from, to, letter, () =>
          editor.state.update(editor.state.replaceSelection(letter)),
        ),
      );
    if (!handled)
      editor.dispatch(editor.state.replaceSelection(letter), {
        userEvent: "input.type",
      });
  }
}
async function pick(editor: EditorView, label: string) {
  startCompletion(editor);
  await vi.waitFor(() =>
    expect(currentCompletions(editor.state).length).toBeGreaterThan(0),
  );
  const option = currentCompletions(editor.state).find(
    (item) => item.label === label,
  );
  if (typeof option?.apply !== "function") throw new Error(`No ${label}`);
  const { head } = editor.state.selection.main;
  const line = editor.state.doc.lineAt(head);
  const before = line.text.slice(0, head - line.from);
  const start = Math.max(before.lastIndexOf("/"), before.lastIndexOf("\\"));
  option.apply(editor, option, line.from + start, head);
}

describe("closing pairs", () => {
  it("closes pairs, types over the end and leaves apostrophes", () => {
    const editor = edit("¦");
    type(editor, "don't (a) \"b\" `c` [[d]] 5'");
    expect(marked(editor)).toBe("don't (a) \"b\" `c` [[d]] 5'¦");
    type(editor, " (");
    expect(marked(editor)).toMatch(/ \(¦\)$/);
  });

  it("wraps a selection and closes a code block", () => {
    const editor = edit("a ¦word¦ b");
    type(editor, "[");
    expect(marked(editor)).toBe("a [¦word¦] b");
    const block = edit("¦");
    type(block, "```js");
    expect(marked(block)).toBe("```js¦```");
  });
});

describe("blocks in the slash menu", () => {
  it("puts blocks on lines of their own with the cursor inside", async () => {
    const editor = edit("Text\n/call¦\nMore");
    await pick(editor, "Callout");
    expect(marked(editor)).toBe("Text\n\n> [!note]\n> ¦\n\nMore");
    const same = edit("Text /form¦");
    await pick(same, "Formula");
    expect(marked(same)).toBe("Text \n\n$$\n¦\n$$\n");
    const link = edit("See /li¦");
    await pick(link, "Link");
    expect(marked(link)).toBe("See [¦](https://)");
  });
});

describe("footnotes", () => {
  it("uses the next number and goes to the text", () => {
    const editor = edit("One[^1] two¦ three\n\n[^1]: First\n[^3]: Third\n");
    insertFootnote(editor);
    expect(marked(editor)).toBe(
      "One[^1] two[^4] three\n\n[^1]: First\n[^3]: Third\n[^4]: ¦\n",
    );
  });

  it("moves selected words into the footnote", () => {
    const editor = edit("The tower ¦built in 1889¦ is tall.");
    insertFootnote(editor);
    expect(marked(editor)).toBe(
      "The tower[^1] is tall.\n\n[^1]: built in 1889¦\n",
    );
    const last = edit("End¦");
    insertFootnote(last);
    expect(marked(last)).toBe("End[^1]\n\n[^1]: ¦");
  });
});

describe("formula suggestions", () => {
  it("knows where a formula is", () => {
    const inside = (text: string) => {
      const editor = edit(text);
      return inFormula(editor.state, editor.state.selection.main.head);
    };
    expect(inside("a $x¦")).toBe(true);
    expect(inside("a $x$ b¦")).toBe(false);
    expect(inside("$$\nx¦\n$$")).toBe(true);
    expect(inside("$$\nx\n$$\n\ny¦")).toBe(false);
    expect(inside("```\n$x¦\n```")).toBe(false);
  });

  it("inserts a fraction with the cursor in its first gap", async () => {
    const editor = edit("$\\fr¦$");
    await pick(editor, "\\frac");
    expect(marked(editor)).toBe("$\\frac{¦}{}$");
  });

  it("offers nothing outside a formula", async () => {
    const editor = edit("C:\\fr¦");
    startCompletion(editor);
    await new Promise((done) => setTimeout(done, 30));
    expect(currentCompletions(editor.state)).toEqual([]);
  });
});

describe("contents", () => {
  it("lists headings in the editor and follows their names", () => {
    const editor = edit("¦Start\n\n[toc]\n\n# One\n\n## Two *b*\n");
    const names = () =>
      [...editor.dom.querySelectorAll(".cm-copper-contents button")].map(
        (item) => item.textContent,
      );
    expect(names()).toEqual(["One", "Two b"]);
    const at = editor.state.doc.toString().indexOf("One");
    editor.dispatch({ changes: { from: at, to: at + 3, insert: "First" } });
    expect(names()).toEqual(["First", "Two b"]);
    editor.dom
      .querySelectorAll(".cm-copper-contents button")[1]
      ?.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
      );
    const { head } = editor.state.selection.main;
    expect(editor.state.doc.lineAt(head).text).toBe("## Two *b*");
  });

  it("lists headings in reading mode and exports", () => {
    const { fragment } = renderDocument(
      "[TOC]\n\n# One\n\n## [Two](x.md)\n\n`[toc]`",
    );
    const links = [...fragment.querySelectorAll(".contents a")];
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["One", "#one"],
      ["Two", "#two"],
    ]);
    expect(fragment.querySelectorAll(".contents")).toHaveLength(1);
  });
});
