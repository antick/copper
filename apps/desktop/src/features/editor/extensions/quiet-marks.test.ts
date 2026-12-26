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
    lines("[[Plan]] [[Plan#Goals|the goals]] `[[Code]]` ![[Plan]]")[0],
  ).toBe("Plan the goals [[Code]] ![[Plan]]");
  // Pictures are drawn after their source, like `![](pic.png)`.
  expect(lines("![[pic.png|300]]")[0]).toBe(
    "![[pic.png|300]]Image unavailable",
  );
});

it("shows signs that are text, and hides marks around text", () => {
  const shown = lines(
    "2 * 3 = 6\n2*3 = 6\n(1)*(2) = 2\nsnake_case __init__\n**bold** *it* _it_ 2 * 3\n* item",
  );
  expect(shown.slice(0, 3)).toEqual(["2 * 3 = 6", "2*3 = 6", "(1)*(2) = 2"]);
  expect(shown[3]).toMatch(/^snake_case /);
  expect(shown[4]).toBe("bold it it 2 * 3");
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
