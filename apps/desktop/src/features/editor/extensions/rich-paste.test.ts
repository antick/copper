import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commandFromKeyboard } from "@/app/commands/registry";
import {
  createCopperEditor,
  setCopperEditorReadOnly,
} from "@/features/editor/create-editor";
import { htmlToMarkdown } from "@/features/editor/extensions/html-to-markdown";
import { keyLabel } from "@/features/editor/markdown-format";

describe("copied HTML", () => {
  it.each([
    [
      '<h2>Plan</h2><p>See <a href="https://a.b/x_(1)">the <b>docs</b></a> and <em>go</em>.</p>',
      "## Plan\n\nSee [the **docs**](https://a.b/x_%281%29) and *go*.",
    ],
    [
      "<ul><li>One<ul><li>Two</li></ul></li><li>Three</li></ul>",
      "- One\n  - Two\n- Three",
    ],
    ['<ol start="3"><li>a</li><li>b</li></ol>', "3. a\n4. b"],
    [
      '<ul><li><input type="checkbox" checked> Done</li><li><input type="checkbox"> Open</li></ul>',
      "- [x] Done\n- [ ] Open",
    ],
    [
      '<pre><code class="language-ts">const a = `x`;\n  b();</code></pre>',
      "```ts\nconst a = `x`;\n  b();\n```",
    ],
    [
      "<table><tr><th>A</th><th>B</th></tr><tr><td>1|2</td><td><b>x</b><br>y</td></tr></table>",
      "| A | B |\n| --- | --- |\n| 1\\|2 | **x** y |",
    ],
    ["<table><tr><td><h1>Page</h1></td></tr></table>", "# Page"],
    ["<p><s>old</s> new</p>", "~~old~~ new"],
    [
      '<b style="font-weight:normal" id="docs-internal-guid-1"><p><span style="font-weight:700">Bold</span> <span style="font-weight:400">plain</span></p></b>',
      "**Bold** plain",
    ],
    ['<a href="https://a.b/c">https://a.b/c</a>', "https://a.b/c"],
    ["<p>a <b>b</b></p><p>1 * 2 [x]</p>", "a **b**\n\n1 \\* 2 \\[x\\]"],
  ])("%s", (html, markdown) => {
    expect(htmlToMarkdown(html)).toBe(markdown);
  });

  it("drops scripts, unsafe links and embedded data", () => {
    const markdown = htmlToMarkdown(
      '<script>x()</script><style>p{}</style><p><a href="javascript:x()">click</a> <img src="data:image/png;base64,AAAA" alt="pic"> <a href="/local">here</a> <b>ok</b></p>',
    );
    expect(markdown).toBe("click pic here **ok**");
  });

  it("leaves unformatted text to the plain paste", () => {
    expect(htmlToMarkdown("<div><span>Just text</span></div>")).toBeNull();
    expect(htmlToMarkdown("<pre>one line</pre>")).toBeNull();
  });
});

const views: EditorView[] = [];
function editor(doc: string, onPasteImages?: (images: File[]) => void) {
  const parent = document.body.appendChild(document.createElement("div"));
  const view = createCopperEditor({ parent, doc, onPasteImages });
  view.dispatch({ selection: { anchor: doc.length } });
  views.push(view);
  return view;
}
afterEach(() => {
  for (const view of views.splice(0)) {
    view.dom.parentElement?.remove();
    view.destroy();
  }
});

function paste(
  view: EditorView,
  data: Record<string, string>,
  files: File[] = [],
) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(event, {
    clipboardData: {
      types: Object.keys(data),
      files,
      getData: (type: string) => data[type] ?? "",
    },
  });
  view.contentDOM.dispatchEvent(event);
}
const rich = { "text/plain": "Hi", "text/html": "<b>Hi</b>" };
const png = () => new File(["x"], "image.png", { type: "image/png" });

describe("pasting into a note", () => {
  it("keeps formatting in text and takes plain text in code", () => {
    const note = editor("Say ");
    paste(note, rich);
    expect(note.state.doc.toString()).toBe("Say **Hi**");
    const code = editor("```\n");
    paste(code, rich);
    expect(code.state.doc.toString()).toBe("```\nHi");
  });
  it("takes text copied from a code editor as it is", () => {
    const view = editor("");
    paste(view, { ...rich, "vscode-editor-data": "{}" });
    expect(view.state.doc.toString()).toBe("Hi");
  });
  it("hands over images, but prefers text that comes with a picture", () => {
    const images = vi.fn();
    const view = editor("", images);
    paste(view, { "text/html": "<img src='https://a.b/c.png'>" }, [png()]);
    expect(images).toHaveBeenCalledOnce();
    expect(view.state.doc.toString()).toBe("");
    paste(view, rich, [png()]);
    expect(images).toHaveBeenCalledOnce();
    expect(view.state.doc.toString()).toBe("**Hi**");
  });
  it("changes nothing in a read-only note", () => {
    const images = vi.fn();
    const view = editor("a", images);
    setCopperEditorReadOnly(view, true);
    paste(view, {}, [png()]);
    paste(view, rich);
    expect(images).not.toHaveBeenCalled();
    expect(view.state.doc.toString()).toBe("a");
  });
});

describe("shortcuts in the editor", () => {
  /** Presses a key and says if the editor used it. */
  function press(view: EditorView, key: string, code: number, shift = false) {
    const event = new KeyboardEvent("keydown", {
      key,
      ctrlKey: true,
      shiftKey: shift,
      keyCode: code,
      bubbles: true,
      cancelable: true,
      code: code === 220 ? "Backslash" : "",
    });
    view.contentDOM.dispatchEvent(event);
    return {
      used: event.defaultPrevented,
      command: commandFromKeyboard(event),
    };
  }
  const selected = (doc: string) => {
    const view = editor(doc);
    view.dispatch({ selection: { anchor: 0, head: doc.length } });
    return view;
  };

  it("leaves app shortcuts to the app", () => {
    const view = editor("(a)");
    for (const [key, code, shift] of [
      ["k", 75],
      ["n", 78],
      ["o", 79],
      ["p", 80],
      ["s", 83],
      ["w", 87],
      ["/", 191],
      [",", 188],
      ["F", 70, true],
      ["B", 66, true],
      ["T", 84, true],
      ["J", 74, true],
      ["\\", 220],
      ["|", 220, true],
    ] as [string, number, boolean?][]) {
      const { used, command } = press(view, key, code, shift);
      expect([key, used, Boolean(command)]).toEqual([key, false, true]);
    }
    expect(view.state.doc.toString()).toBe("(a)");
  });

  it("uses Ctrl+B for bold, and Ctrl+K only with a selection", () => {
    const bold = selected("hi");
    expect(press(bold, "b", 66).used).toBe(true);
    expect(bold.state.doc.toString()).toBe("**hi**");
    expect(press(bold, "b", 66).used).toBe(true);
    expect(bold.state.doc.toString()).toBe("hi");
    const link = selected("hi");
    expect(press(link, "k", 75).used).toBe(true);
    expect(link.state.doc.toString()).toBe("[hi](https://)");
  });

  it("takes a mark away without touching the other one", () => {
    const view = selected("***hi***");
    press(view, "i", 73);
    expect(view.state.doc.toString()).toBe("**hi**");
    press(view, "i", 73);
    expect(view.state.doc.toString()).toBe("***hi***");
  });

  it.each([
    ["1", 49, false, "# hi"],
    ["3", 51, false, "### hi"],
    ["&", 55, true, "1. hi"],
    ["*", 56, true, "- hi"],
    ["(", 57, true, "- [ ] hi"],
    [">", 190, true, "> hi"],
    ["X", 88, true, "~~hi~~"],
    ["e", 69, false, "`hi`"],
  ])("Ctrl+%s adds and removes a format", (key, code, shift, expected) => {
    const view = selected("hi");
    expect(press(view, key, code, shift).used).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
    press(view, key, code, shift);
    expect(view.state.doc.toString()).toBe("hi");
  });

  it("writes keys the way each platform does", () => {
    expect(keyLabel("Mod-Shift-x", true)).toBe("⇧⌘X");
    expect(keyLabel("Mod-Shift-x", false)).toBe("Ctrl+Shift+X");
  });
});
