import { expect, it } from "vitest";
import { moveSection, renderDocument } from "./render";

it("creates unique heading anchors, tables and inert lists", () => {
  const { fragment, headings } = renderDocument(
    "# Hello\n\n## Hello\n\n- [x] yes\n\n| A |\n|---|\n| b |",
  );
  expect(headings.map((h) => h.id)).toEqual(["hello", "hello-1"]);
  expect(fragment.querySelector("td")?.textContent).toBe("b");
  expect(fragment.querySelector("input")?.disabled).toBe(true);
});
it("does not load untrusted markup, links or remote images", () => {
  const { fragment } = renderDocument(
    "<script>alert(1)</script>\n\n![test](https://example.com/x.png) [run](javascript:alert(1))",
  );
  expect(fragment.querySelector("script,img[src],a")).toBeNull();
});
it("renders math, code, footnotes and emoji", () => {
  const { fragment } = renderDocument(
    "$x^2$ :smile: [^1]\n\n[^1]: Text\n\n~~~js\nconst x=42\n~~~",
  );
  expect(fragment.querySelector(".katex")).toBeTruthy();
  expect(fragment.querySelector(".hljs-keyword")).toBeTruthy();
  expect(fragment.querySelector(".footnote-ref")).toBeTruthy();
  expect(fragment.textContent).toContain("😄");
});
it("moves nested content with its parent and ignores fenced headings", () => {
  const text = "# A\n## Child\n~~~\n# Literal\n~~~\n# B\n";
  expect(moveSection(text, 0, 2)).toBe(
    "# B\n# A\n## Child\n~~~\n# Literal\n~~~\n",
  );
  expect(moveSection(text, 0, 1)).toBe(text);
});

it("moves sections around a task board and never into it", () => {
  const board =
    "<!-- task-board -->\n## To do\n\n- [ ] a\n\n## Done\n\n- [x] b\n<!-- /task-board -->\n\n";
  const source = `## First\n\n${board}## Last\n\nEnd\n\n## Tail\n`;
  const { fragment, headings } = renderDocument(source);
  expect(headings.map(({ label }) => label)).toEqual(["First", "Last", "Tail"]);
  expect(fragment.querySelector("#to-do")?.textContent).toBe("To do");
  const moved = `## Last\n\nEnd\n\n## First\n\n${board}## Tail\n`;
  expect(moveSection(source, 1, 0)).toBe(moved);
  expect(moveSection(source, 0, 1)).toBe(moved);
  expect(moveSection(moved, 0, 1)).toBe(source);
});

it("leaves a note's properties out of the text and of section moves", () => {
  const source = "---\ntype: trip\ntags: [a]\n---\n# One\n\nx\n\n# Two\n";
  const { fragment, headings } = renderDocument(source);
  expect(headings.map(({ label }) => label)).toEqual(["One", "Two"]);
  expect(fragment.textContent).not.toContain("trip");
  expect(moveSection(source, 1, 0)).toBe(
    "---\ntype: trip\ntags: [a]\n---\n# Two\n# One\n\nx\n\n",
  );
  expect(
    renderDocument("---\nJust text\n---\nMore").fragment.textContent,
  ).toContain("Just text");
});
