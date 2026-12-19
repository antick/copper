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
