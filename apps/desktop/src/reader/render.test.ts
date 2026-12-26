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

it("shows wiki links, highlights, sized pictures and safe tags", () => {
  const { fragment } = renderDocument(
    "[[Trips/Lisbon.md#Costs]] [[Plan|the plan]] ==very **good**== ![[Maps/city map.png|300]] <kbd>Ctrl</kbd> m<sup>2</sup> a<br>b\n\n| A |\n|---|\n| [[Plan\\|cell]] |",
  );
  const links = [...fragment.querySelectorAll<HTMLElement>("a[data-wiki]")];
  expect(links.map((a) => [a.textContent, a.dataset.wiki])).toEqual([
    ["Lisbon", "Trips/Lisbon.md#Costs"],
    ["the plan", "Plan"],
    ["cell", "Plan"],
  ]);
  expect(fragment.querySelector("mark strong")?.textContent).toBe("good");
  const image = fragment.querySelector("img");
  expect(image?.dataset.local).toBe("Maps/city%20map.png");
  expect(image?.getAttribute("width")).toBe("300");
  expect(image?.alt).toBe("city map.png");
  expect(fragment.querySelector("kbd")?.textContent).toBe("Ctrl");
  expect(fragment.querySelector("sup")?.textContent).toBe("2");
  expect(fragment.querySelector("p br")).toBeTruthy();
});

it("hides comments and block ids and leaves other text alone", () => {
  const { fragment } = renderDocument(
    "Shown %%not this%% text ^my-id\n\n%%\n# Hidden\n\nmore\n%%\n\n%% one line %%\n\n- item ^row-1\n\n50%% and x ^2",
  );
  expect(fragment.textContent).not.toMatch(
    /not this|Hidden|more|one line|my-id/,
  );
  expect(fragment.querySelector("h1")).toBeNull();
  const ids = [...fragment.querySelectorAll<HTMLElement>("[data-block]")];
  expect(ids.map((node) => node.dataset.block)).toEqual(["my-id", "row-1"]);
  expect(fragment.textContent).toContain("50%% and x ^2");
});

it("keeps note syntax in code and unsafe tags as text", () => {
  const { fragment } = renderDocument(
    "`[[A]] ==b== %%c%%` <kbd onclick=x>k</kbd> <sub>open a == b == c\n\n~~~\n[[A]] ^abc\n~~~",
  );
  expect(fragment.querySelector("a,mark,kbd,sub")).toBeNull();
  expect(fragment.querySelector("code")?.textContent).toBe("[[A]] ==b== %%c%%");
  expect(fragment.querySelector("pre")?.textContent).toContain("[[A]] ^abc");
  expect(fragment.textContent).toContain("<kbd onclick=x>");
  expect(fragment.textContent).toContain("a == b == c");
});

it("shows calculations with their answers", () => {
  const { fragment } = renderDocument(
    "Rate = $25\n\n```calc\n# Work\nRate * 4\n<b>\n```\n\n```js\n1\n```",
    { sourceLines: true },
  );
  const block = fragment.querySelector<HTMLElement>(".calc-block");
  expect(
    [...(block?.children ?? [])].map((line) =>
      [...line.children].map((part) => part.textContent),
    ),
  ).toEqual([["# Work"], ["Rate * 4", "$100"], ["<b>"]]);
  expect(block?.dataset.sourceStart).toBe("3");
  expect(fragment.querySelectorAll("pre")).toHaveLength(1);
});
