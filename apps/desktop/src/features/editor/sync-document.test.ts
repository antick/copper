import { afterEach, expect, it } from "vitest";
import {
  createCopperEditor,
  syncCopperEditorDocument,
} from "@/features/editor/create-editor";

let host: HTMLElement;
const open = (doc: string) => {
  host = document.createElement("div");
  document.body.append(host);
  return createCopperEditor({ parent: host, doc });
};
afterEach(() => host.remove());

it.each([
  ["above", "New\n\nOne\n\nTwo\n\nThree\n", "New\n\nOne\n\nTw"],
  ["below", "One\n\nTwo\n\nMore\n\nThree\n", "One\n\nTw"],
])("keeps the cursor when text comes in %s it", (_, after, before) => {
  const view = open("One\n\nTwo\n\nThree\n");
  view.dispatch({ selection: { anchor: 7 } });
  syncCopperEditorDocument(view, after);
  expect(view.state.sliceDoc(0, view.state.selection.main.head)).toBe(before);
  view.destroy();
});

it("ends with exactly the new text", () => {
  const texts = [
    "",
    "aaa",
    "aa",
    "aaaa",
    "abab",
    "ab",
    "x\ny",
    "x\n\ny",
    "🌳a",
    "🌲a",
  ];
  for (const before of texts)
    for (const after of texts) {
      const view = open(before);
      syncCopperEditorDocument(view, after);
      expect(view.state.doc.toString()).toBe(after);
      view.destroy();
      host.remove();
    }
  const view = open("a\nb");
  syncCopperEditorDocument(view, "a\r\nc\r\n");
  expect(view.state.doc.toString()).toBe("a\nc\n");
  view.destroy();
});
