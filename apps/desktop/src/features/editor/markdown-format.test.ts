import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyMarkdownFormat,
  type MarkdownFormat,
} from "@/features/editor/markdown-format";

const CASES: Array<[MarkdownFormat, string]> = [
  ["bold", "**hello**"],
  ["italic", "*hello*"],
  ["heading", "## hello"],
  ["link", "[hello](https://)"],
  ["list", "- hello"],
  ["task", "- [ ] hello"],
  ["quote", "> hello"],
  ["code", "`hello`"],
];

let view: EditorView | undefined;
afterEach(() => view?.destroy());

describe("Markdown formatting", () => {
  for (const [format, expected] of CASES) {
    it(`applies ${format} to the active CodeMirror selection`, () => {
      const parent = document.body.appendChild(document.createElement("div"));
      view = new EditorView({
        parent,
        state: EditorState.create({
          doc: "hello",
          selection: { anchor: 0, head: 5 },
        }),
      });
      applyMarkdownFormat(view, format);
      expect(view.state.doc.toString()).toBe(expected);
      expect(view.hasFocus).toBe(true);
    });
  }
});

describe("using a format again", () => {
  // The bars mark the selection.
  it.each<[MarkdownFormat, string, string]>([
    ["italic", "a |foo| b", "a *foo* b"],
    ["italic", "|foo|*x*", "_foo_*x*"],
    ["italic", "*x*|foo|*y*", "*x*_foo_*y*"],
    ["bold", "|foo|**x**", "__foo__**x**"],
    ["italic", "**|foo|**", "***foo***"],
    ["bold", "*|foo|*", "***foo***"],
    ["strike", "**|foo|**", "**~~foo~~**"],
  ])("takes %s from %s away", (format, source, formatted) => {
    const [before = "", selected = ""] = source.split("|");
    const doc = source.replaceAll("|", "");
    view = new EditorView({
      state: EditorState.create({
        doc,
        selection: {
          anchor: before.length,
          head: before.length + selected.length,
        },
        extensions: markdown({ base: markdownLanguage }),
      }),
    });
    applyMarkdownFormat(view, format);
    expect(view.state.doc.toString()).toBe(formatted);
    applyMarkdownFormat(view, format);
    expect(view.state.doc.toString()).toBe(doc);
    const { from, to } = view.state.selection.main;
    expect(view.state.sliceDoc(from, to)).toBe(selected);
  });

  it("takes underscores away too", () => {
    view = new EditorView({
      state: EditorState.create({
        doc: "a _foo_",
        selection: { anchor: 3, head: 6 },
        extensions: markdown({ base: markdownLanguage }),
      }),
    });
    applyMarkdownFormat(view, "italic");
    expect(view.state.doc.toString()).toBe("a foo");
  });
});
