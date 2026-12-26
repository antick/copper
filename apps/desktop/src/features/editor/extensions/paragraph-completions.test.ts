import {
  completionStatus,
  currentCompletions,
  startCompletion,
} from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";
import type { ParagraphLinks } from "@/features/editor/extensions/paragraph-completions";

let view: EditorView | undefined;
afterEach(() => {
  view?.destroy();
  document.body.replaceChildren();
});
async function complete(doc: string, paragraphs: ParagraphLinks) {
  const onError = vi.fn();
  view = createCopperEditor({
    parent: document.body,
    doc: doc.replace("¦", ""),
    path: "Trip.md",
    completions: { path: "Trip.md", paragraphs, onError },
  });
  view.focus();
  view.dispatch({ selection: { anchor: doc.indexOf("¦") } });
  startCompletion(view);
  const editor = view;
  await vi.waitFor(() => expect(completionStatus(editor.state)).toBe("active"));
  const [option] = currentCompletions(editor.state);
  const choose = () => {
    if (typeof option.apply === "function") {
      const from = editor.state.doc.toString().indexOf("((");
      option.apply(editor, option, from, doc.indexOf("¦"));
    }
  };
  return { editor, option, choose, onError };
}

describe("links to paragraphs", () => {
  it("names a paragraph of another note and links to it", async () => {
    const name = vi.fn(async () => "abc123");
    const { editor, option, choose } = await complete("See ((har¦)) now", {
      suggest: async () => [
        {
          path: "Harbor.md",
          title: "Harbor",
          from: 2,
          text: "The **harbor** opens\nin May.",
          link: "Harbor",
        },
      ],
      name,
    });
    expect(option).toMatchObject({
      label: "The harbor opens in May.",
      detail: "Harbor",
    });
    choose();
    await vi.waitFor(() =>
      expect(editor.state.doc.toString()).toBe("See [[Harbor#^abc123]] now"),
    );
    expect(name).toHaveBeenCalledTimes(1);
  });

  it("names a paragraph of the same note in one step", async () => {
    const { editor, choose } = await complete("First one.\n\nSee ((fir¦))", {
      suggest: async () => [
        {
          path: "Trip.md",
          title: "Trip",
          from: 0,
          text: "First one.",
          link: "",
        },
      ],
      name: vi.fn(),
    });
    choose();
    expect(editor.state.doc.toString()).toMatch(
      /^First one\. \^([a-z0-9]{6})\n\nSee \[\[#\^\1\]\]$/,
    );
    expect(editor.state.selection.main.head).toBe(editor.state.doc.length);
  });

  it("adds nothing when the paragraph changed", async () => {
    const { editor, choose, onError } = await complete("((x¦))", {
      suggest: async () => [
        { path: "A.md", title: "A", from: 0, text: "Old", link: "A" },
      ],
      name: async () => {
        throw new Error("This paragraph changed. Nothing was written.");
      },
    });
    choose();
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
    expect(editor.state.doc.toString()).toBe("((x))");
  });
});
