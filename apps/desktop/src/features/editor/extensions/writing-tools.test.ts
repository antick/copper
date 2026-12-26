import type { EditorView } from "@codemirror/view";
import { afterEach, expect, it } from "vitest";
import {
  createCopperEditor,
  setCopperEditorSpellCheck,
} from "@/features/editor/create-editor";
import {
  MARKDOWN_COPY,
  prepareFormattedCopy,
} from "@/features/editor/extensions/formatted-copy";
import { noteCount } from "@/features/editor/note-count";
import { clipboardHtml } from "@/reader/clipboard-html";
import { renderDocument } from "@/reader/render";
import { readsRightToLeft } from "../../../../shared/text-direction";

let view: EditorView | undefined;
afterEach(() => {
  view?.destroy();
  document.body.replaceChildren();
});
function edit(doc: string) {
  view = createCopperEditor({ parent: document.body, doc });
  return view;
}

function clipboardEvent(type: string, values: Record<string, string> = {}) {
  const store = new Map(Object.entries(values));
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      files: [],
      get types() {
        return [...store.keys()];
      },
      getData: (name: string) => store.get(name) ?? "",
      setData: (name: string, value: string) => store.set(name, value),
      clearData: () => store.clear(),
    },
  });
  return { event, store };
}

it("copies Markdown with formatted text and pastes the Markdown back", async () => {
  await import("@/reader/clipboard-html");
  prepareFormattedCopy();
  await new Promise((done) => setTimeout(done, 0));
  const source = "# Plan\n\n- **One** [[Note|two]]\n- [x] Done";
  const editor = edit(source);
  editor.dispatch({ selection: { anchor: 0, head: source.length } });
  const { event, store } = clipboardEvent("copy");
  // Browsers send the event to the line where the selection starts.
  editor.contentDOM.querySelector(".cm-line")?.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(store.get("text/plain")).toBe(source);
  expect(store.get("text/html")).toMatch(/<h1>Plan<\/h1>/);
  expect(store.get(MARKDOWN_COPY)).toBe("1");
  const paste = clipboardEvent("paste", Object.fromEntries(store));
  editor.contentDOM.dispatchEvent(paste.event);
  expect(editor.state.doc.toString()).toBe(source);
  const cut = clipboardEvent("cut");
  editor.dispatch({ selection: { anchor: 0, head: 6 } });
  editor.contentDOM.dispatchEvent(cut.event);
  expect(editor.state.doc.line(1).text).toBe("");
});

it("leaves out what other apps can't use", () => {
  const html = clipboardHtml(
    "[[A#b|label]] $x$ ![Map](map.png)\n\n- [x] Done\n\n[web](https://a.b)",
  );
  expect(html).toContain("label");
  expect(html).toContain("<math");
  expect(html).toMatch(/☑\s+Done/);
  expect(html).toContain('href="https://a.b"');
  expect(html).not.toMatch(/class=|data-|<img|katex-html/);
});

it("marks lines that read from right to left", () => {
  expect(readsRightToLeft("مرحبا Copper")).toBe(true);
  expect(readsRightToLeft("12. שלום")).toBe(true);
  expect(readsRightToLeft("Copper مرحبا")).toBe(false);
  const editor = edit("Hello\n\n- [ ] مرحبا\n\n# שלום");
  const lines = [...editor.dom.querySelectorAll<HTMLElement>(".cm-line")];
  expect(lines.map((line) => line.dir)).toEqual(["", "", "rtl", "", "rtl"]);
  const { fragment } = renderDocument(
    "Hello\n\nمرحبا\n\n| שלום | a |\n|---|---|",
  );
  expect(fragment.querySelectorAll('[dir="rtl"]')).toHaveLength(2);
});

it("checks spelling in text but not in code, and can be turned off", () => {
  const editor = edit("Text\n\n```\ncode\n```");
  expect(editor.contentDOM.getAttribute("spellcheck")).toBe("true");
  expect(
    editor.dom
      .querySelector(".cm-copper-code-line")
      ?.getAttribute("spellcheck"),
  ).toBe("false");
  setCopperEditorSpellCheck(editor, false);
  expect(editor.contentDOM.getAttribute("spellcheck")).toBe("false");
});

it("counts words of the note or the selection", () => {
  expect(noteCount("---\na: b\n---\nOne two don't", "")).toBe(
    "3 words · 1 min",
  );
  expect(noteCount("One two", "One")).toBe("1 word selected");
});
