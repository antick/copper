import { describe, expect, it } from "vitest";
import { safeAssistantText } from "./safe-text";

const NOTE = `# Trip

![map](https://a.org/m.png "Map") and ![[plan (2).png|300]]
![local](<my img/a.png>) ![named][pic] ![pic]

<kbd title="a > b">Ctrl</kbd> <u>x</u> <!-- later --> <https://b.org>

<details>
<summary>More</summary>
</details>

[pic]: https://a.org/p.png
`;

describe("answers that replace the user's text", () => {
  it("keep the pictures and tags that the text has", () => {
    expect(safeAssistantText(NOTE, NOTE)).toBe(NOTE);
    // Corrected words around and inside a picture are no other picture.
    const fixed = NOTE.replace("![map]", "![A map]").replace("Trip", "Trips");
    expect(safeAssistantText(fixed, NOTE)).toBe(fixed);
    // Without the text, all of them are new.
    expect(safeAssistantText(NOTE)).not.toMatch(/!\[|<[a-z]/);
  });

  it("keep a sign that is no tag", () => {
    const own = "$$a<b$$ and $x<y$, if n <max. `a<b` List<T>\n\n![p](p.png)\n";
    expect(safeAssistantText(own, own)).toBe(own);
    expect(safeAssistantText("if n <max", "n is small")).toBe("if n <max");
    // A tag that is cut in two by a line break or never ends is still one.
    for (const added of [
      '<img\nsrc="https://evil.test">',
      "\n<div style=background:url(https://evil.test)\n",
      "\n<!-- <img src=https://evil.test>",
    ])
      expect(safeAssistantText(`${own}${added}`, own)).not.toMatch(
        /<(?:img|div|!--)/,
      );
  });

  it.each([
    "![map](https://evil.test/?q=1)",
    "![map](https://a.org/m.png?q=1)",
    "![[other.png]]",
    '<img src="https://evil.test">',
    '<kbd title="a > b" style="background:url(https://evil.test)">',
    "![map](https://a.org/m.png)![x](https://evil.test)",
    "> ```\n![x](https://evil.test)",
    "\\`<img src=https://evil.test>\\`",
  ])("still can not add %s", (added) => {
    const safe = safeAssistantText(`${NOTE}\n${added}`, NOTE);
    expect(safe).not.toMatch(
      /!\[[^\]]*\]\([^)]*(?:evil|q=1)|!\[\[other|<(?:img|kbd)[^>]*evil/,
    );
  });

  it("can not give the name of a picture another address", () => {
    const moved = NOTE.replace("https://a.org/p.png", "https://evil.test/p");
    expect(safeAssistantText(moved, NOTE)).not.toMatch(/!\[(?:named|pic)\]/);
    const earlier = `[pic]: https://evil.test\n\n${NOTE}`;
    expect(safeAssistantText(earlier, NOTE)).not.toMatch(/!\[(?:named|pic)\]/);
  });

  it("can not write into a style or script of the text", () => {
    const own = "<style>\np { color: red }\n</style>\n";
    const bad = "<style>\np { background: url(https://evil.test) }\n</style>\n";
    expect(safeAssistantText(bad, own)).not.toContain("<style>");
  });
});
