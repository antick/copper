import { afterEach, expect, it, vi } from "vitest";
import { focusEditorPane } from "@/components/shell/editor-pane-focus";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function frames() {
  const queue: FrameRequestCallback[] = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    queue.push(callback);
    return queue.length;
  });
  return () => queue.shift()?.(0);
}

it("focuses the focused pane's editor, not its tab, once the editor mounts", () => {
  const next = frames();
  document.body.innerHTML = `
    <section class="copper-pane-editor" data-focused="false"><div class="cm-content" tabindex="0" id="other"></div></section>
    <section class="copper-pane-editor" data-focused="true"><button role="tab" aria-selected="true">a.md</button></section>`;
  focusEditorPane();
  next();
  expect(document.activeElement).toBe(document.body);
  const editor = document.createElement("div");
  editor.className = "cm-content";
  editor.tabIndex = 0;
  document.querySelector('[data-focused="true"]')?.append(editor);
  next();
  expect(document.activeElement).toBe(editor);
});

it("falls back to the selected tab when the pane shows no editor", () => {
  const next = frames();
  document.body.innerHTML = `<section class="copper-pane-editor" data-focused="true"><button role="tab" aria-selected="true">image.png</button></section>`;
  focusEditorPane();
  for (let index = 0; index < 30; index++) next();
  expect(document.activeElement).toHaveTextContent("image.png");
});
