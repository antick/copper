import type { EditorView } from "@codemirror/view";
import { afterEach, expect, it } from "vitest";
import { createCopperEditor } from "@/features/editor/create-editor";

let view: EditorView | undefined;
afterEach(() => {
  view?.destroy();
  document.body.replaceChildren();
});
const lines = (doc: string) => {
  view = createCopperEditor({ parent: document.body, doc });
  return [...view.dom.querySelectorAll(".cm-line")].map(
    (line) => line.textContent,
  );
};

it("shows wiki links by name, and leaves code and embeds as written", () => {
  expect(
    lines("[[Plan]] [[Plan#Goals|the goals]] `[[Code]]` ![[pic.png]]")[0],
  ).toBe("Plan the goals [[Code]] ![[pic.png]]");
});

it("draws the date and priority of a to-do only when they are valid", () => {
  const [todo, broken, text] = lines(
    "- [ ] Call [due:: 2026-12-31] [priority:: high]\n- [ ] Call [due:: soon]\nCall [due:: 2026-12-31]",
  );
  expect(todo).toMatch(/Call .*31.* High$/);
  expect(todo).not.toContain("::");
  expect(broken).toContain("[due:: soon]");
  expect(text).toContain("[due:: 2026-12-31]");
});
