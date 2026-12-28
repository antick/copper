import { expect, it } from "vitest";
import { spokenSentences } from "@/features/read-aloud/sentences";

const said = (source: string) => spokenSentences(source).map((s) => s.text);

it("reads text without marks and knows where each sentence is", () => {
  const source =
    "---\ntitle: No\n---\n\n# The *plan*\n\nMina has **two** boats. She likes\nthe [red one](https://example.com/a_b), see [[Boats/Red|that note]].\n";
  const sentences = spokenSentences(source);
  expect(sentences.map(({ text, line }) => [line, text])).toEqual([
    [5, "The plan"],
    [7, "Mina has two boats."],
    [7, "She likes the red one, see that note."],
  ]);
  expect(source.slice(sentences[1].from, sentences[1].to)).toBe(
    "Mina has **two** boats.",
  );
});

it("knows the place of a label that its address has too", () => {
  for (const [source, label] of [
    ["- [example.com](https://example.com)\n", "example.com"],
    ["[Shade](Shade.md)\n", "Shade"],
    ["See [[Shade|Shade]]\n", "See [[Shade|Shade"],
  ]) {
    const [{ from, to }] = spokenSentences(source);
    expect(source.slice(from, to)).toBe(label);
    expect(from).toBe(source.indexOf(label));
  }
});

it("leaves out code, formulas, pictures, comments and addresses", () => {
  expect(
    said(
      [
        "Before.",
        "```js",
        "const a = 1;",
        "```",
        "$$",
        "x^2",
        "$$",
        "![A picture](a.png) ![[sound.webm]]",
        "<!-- hidden --> %%private%%",
        "---",
        "[ref]: https://example.com",
        "Read https://example.com/x now[^1]. It costs $5 or $6, and $a^2$ is a formula.",
        "",
        "$$ y = 2 $$",
        "",
        "Use `copper list` here. ^block1",
        "",
        "[^1]: The note.",
      ].join("\n"),
    ),
  ).toEqual([
    "Before.",
    "Read now.",
    "It costs $5 or $6, and is a formula.",
    "Use copper list here.",
    "The note.",
  ]);
});

it("reads lists, to-dos, quotes, callouts and tables line by line", () => {
  expect(
    said(
      "- One\n- [x] Two [due:: 2026-01-01]\n3. Three\n\n> [!tip]- Good idea\n> Inside it.\n\n| Name | Day |\n| --- | :-: |\n| Mina | Fri |\n\nsnake_case and \\*star\\*",
    ),
  ).toEqual([
    "One",
    "Two",
    "Three",
    "Good idea",
    "Inside it.",
    "Name, Day",
    "Mina, Fri",
    "snake_case and *star*",
  ]);
});

it("splits a very long sentence and keeps every word", () => {
  const long = `${"word, ".repeat(200)}end`;
  const parts = spokenSentences(long);
  expect(parts.length).toBeGreaterThan(4);
  expect(Math.max(...parts.map(({ text }) => text.length))).toBeLessThan(221);
  expect(parts.map(({ text }) => text).join(" ")).toBe(long);
  expect(said("字".repeat(500)).join("")).toBe("字".repeat(500));
});

it("has nothing to say about an empty note", () => {
  expect(said("")).toEqual([]);
  expect(said("---\na: b\n---\n\n***\n\n```\ncode\n```\n")).toEqual([]);
});

it("is quick with a large note", () => {
  const source = "A sentence with **some** marks. ".repeat(20).trim();
  const start = performance.now();
  expect(spokenSentences(`${source}\n\n`.repeat(500)).length).toBe(10_000);
  expect(performance.now() - start).toBeLessThan(3_000);
});
