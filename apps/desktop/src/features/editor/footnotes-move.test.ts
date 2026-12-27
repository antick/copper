import { describe, expect, it } from "vitest";
import { renderDocument } from "@/reader/render";
import { withFreeFootnotes, withOwnFootnotes } from "../../../shared/footnotes";

/** What each mark leads to, as the reader shows it. */
const texts = (note: string) => {
  const { fragment } = renderDocument(note);
  return [...fragment.querySelectorAll(".footnote-ref a")].map((mark) =>
    fragment
      .getElementById(mark.getAttribute("href")?.slice(1) ?? "")
      ?.textContent?.replace(/\s*↩.*/s, "")
      .trim(),
  );
};

describe("footnotes of moved text", () => {
  it("gives them free names beside the ones of another note", () => {
    const note = "Coffee[^1] [^a]\n\n[^1]: Brazil\n[^a]: Air\n";
    const text = withFreeFootnotes(
      "Tea[^1] [^2] [^a] `[^1]`\n\n[^1]: China\n[^2]: Japan, see[^1]\n[^a]: Sea\n",
      note,
    );
    expect(text).toBe(
      "Tea[^3] [^2] [^a-2] `[^1]`\n\n[^3]: China\n[^2]: Japan, see[^3]\n[^a-2]: Sea\n",
    );
    expect(texts(`${note}\n${text}`)).toEqual([
      "Brazil",
      "Air",
      "China",
      "Japan, see[3:1]",
      "Sea",
      "China",
    ]);
    // A mark without a text anywhere is only text.
    expect(withFreeFootnotes("[^x]", "[^x]")).toBe("[^x]");
    // A mark whose text is missing does not take the text of the other note.
    expect(withFreeFootnotes("Tea[^1]", note)).toBe("Tea[^2]");
  });

  it("takes along what the text uses and leaves the rest", () => {
    const whole = [
      "One[^a]",
      "",
      "## Two",
      "",
      "Two[^b]",
      "",
      "[^a]: First",
      "    more[^c]",
      "",
      "    ```",
      "    [^b]: no",
      "    ```",
      "[^b]: Second",
      "goes on",
      "[^c]: Third",
      "[^d]: Nobody uses it",
      "",
    ].join("\n");
    const [one = "", two = ""] = whole.split("## Two\n");
    expect(withOwnFootnotes(one, whole)).toBe(
      "One[^a]\n\n[^a]: First\n    more[^c]\n\n    ```\n    [^b]: no\n    ```\n[^c]: Third\n",
    );
    expect(withOwnFootnotes(two, whole)).toBe(
      "\nTwo[^b]\n\n[^b]: Second\ngoes on\n[^d]: Nobody uses it\n",
    );
    expect(withOwnFootnotes("plain\n", whole)).toBe("plain\n");
    const code = "```\n[^a]: code\n```\n";
    expect(withOwnFootnotes(code, code)).toBe(code);
  });

  it("keeps every text when two footnotes have one number", () => {
    const parts = ["## A\na[^1]\n", "## B\nb\n\n[^1]: one\n\n[^1]: two\n"];
    const whole = parts.join("\n");
    // The reader shows the last one.
    expect(texts(whole)).toEqual(["two"]);
    expect(parts.map((part) => withOwnFootnotes(part, whole))).toEqual([
      "## A\na[^1]\n\n[^1]: two\n",
      "## B\nb\n\n[^1]: one\n",
    ]);
  });
});
