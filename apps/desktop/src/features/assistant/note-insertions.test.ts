import { describe, expect, it } from "vitest";
import {
  explanationBlock,
  insertBelowLink,
  sourceLinks,
  summaryBlock,
  webLinks,
  withoutFrontmatter,
  withTag,
} from "@/features/assistant/note-insertions";

describe("sourceLinks", () => {
  it("links PDF pages and notes relative to the note, never to itself", () => {
    expect(
      sourceLinks(
        [
          { title: "p", path: "Library/My (1) #2.pdf", page: 3, text: "" },
          { title: "A [b]", path: "Notes/a.md", text: "" },
          { title: "Self", path: "Library/note.md", text: "" },
          { title: "Page", path: "", text: "" },
        ],
        "Library/note.md",
      ),
    ).toEqual([
      "[p. 3](My%20%281%29%20%232.pdf#page=3)",
      "[A b](../Notes/a.md)",
      null,
      null,
    ]);
  });
});

it("marks summaries and explanations as AI text", () => {
  expect(summaryBlock("findings", "# Big\n- One", "m")).toBe(
    "## Summary: Key findings\n\n*Written by AI (m).*\n\n### Big\n- One",
  );
  expect(
    explanationBlock("a\n\nb", "Means x.", "m", "[p. 2](x.pdf#page=2)"),
  ).toBe(
    "> a\n>\n> b\n\nFrom [p. 2](x.pdf#page=2). *Explained by AI (m):*\n\nMeans x.",
  );
});

describe("web links", () => {
  const note = `---
source: https://frontmatter.test
---

See [docs](https://a.test/x_(y)) and https://b.test/page.
More text.

- Item <https://c.test>
- Next, not https:// alone

\`https://code.test\`
\`\`\`
https://fence.test
\`\`\`
https://a.test/x_(y)`;

  it("finds links outside code and frontmatter once", () => {
    expect(webLinks(note)).toEqual([
      "https://a.test/x_(y)",
      "https://b.test/page",
      "https://c.test",
    ]);
  });

  it("leaves code alone in a note with Windows line endings", () => {
    const windows =
      "```sh\ncurl https://code.test\n```\n\nSee https://code.test\n\nEnd\n".replace(
        /\n/g,
        "\r\n",
      );
    expect(webLinks(windows.split("See")[0] ?? "")).toEqual([]);
    expect(insertBelowLink(windows, "https://code.test", "C", "Sum.")).toMatch(
      /^```sh\r\ncurl https:\/\/code\.test\r\n```\r\n\r\nSee https:\/\/code\.test\r\n\n> \*\*C/,
    );
  });

  it("inserts below the whole paragraph", () => {
    const next = insertBelowLink(note, "https://b.test/page", "B", "About\nb.");
    expect(next).toContain(
      "More text.\n\n> **B**: About b. *(AI summary of <https://b.test/page>)*\n\n- Item",
    );
    expect(next?.startsWith("---\nsource: https://frontmatter.test")).toBe(
      true,
    );
  });

  it("keeps a summary inside its list item", () => {
    expect(insertBelowLink(note, "https://c.test", "C", "Sum.")).toContain(
      "- Item <https://c.test>\n\n  > **C**: Sum. *(AI summary of <https://c.test>)*\n\n- Next, not",
    );
  });

  it("puts the summary of a link on a card below its task board", () => {
    const board =
      "<!-- task-board -->\n## To do\n- [ ] Read https://a.test\n- [ ] b\n\n## Done\n- [x] https://z.test\n<!-- /task-board -->";
    const text = `See https://top.test\n${board}\nAfter\n`;
    for (const url of ["https://a.test", "https://z.test"])
      expect(insertBelowLink(text, url, "T", "Sum.")).toBe(
        `See https://top.test\n${board}\n\n> **T**: Sum. *(AI summary of <${url}>)*\n\nAfter\n`,
      );
    expect(insertBelowLink(text, "https://top.test", "T", "Sum.")).toBe(
      `See https://top.test\n\n> **T**: Sum. *(AI summary of <https://top.test>)*\n\n${board}\nAfter\n`,
    );
  });

  it("reports a link that was removed meanwhile", () => {
    expect(insertBelowLink("gone", "https://c.test", "", "")).toBeNull();
  });
});

it("handles frontmatter and tag lines", () => {
  expect(withoutFrontmatter("---\na: 1\n---\nText")).toBe("Text");
  expect(withoutFrontmatter("Text\n---\nmore\n---\n")).toBe(
    "Text\n---\nmore\n---\n",
  );
  expect(withTag("Hello\n", "a")).toBe("Hello\n\n#a");
  expect(withTag("Hello\n\n#a", "b/c")).toBe("Hello\n\n#a #b/c");
});
