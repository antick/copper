import { describe, expect, it } from "vitest";
import {
  addHighlightToNote,
  findQuote,
  formatHighlight,
  occurrenceAt,
  parseHighlights,
  recolorHighlight,
  relativePath,
  resolveVaultPath,
} from "@/features/library/pdf-highlights";
import { pdfPageLink } from "@/features/library/pdf-page-requests";
import { relinkFile } from "../../../shared/vault-links";

const NOTE = "Library/Inbox/Deep Paper.md";
const PDF = "Library/Inbox/Deep Paper (v2).pdf";

describe("highlight blocks", () => {
  it("formats a quote with an encoded page link and optional comment", () => {
    expect(
      formatHighlight(
        { quote: "Local  first\nnotes", page: 3, occurrence: 1 },
        NOTE,
        PDF,
        "  Worth citing.  ",
      ),
    ).toBe(
      "> Local first notes\n> [p. 3](Deep%20Paper%20%28v2%29.pdf#page=3)\n\nWorth citing.",
    );
    expect(
      formatHighlight({ quote: "x", page: 2, occurrence: 2 }, NOTE, PDF),
    ).toBe("> x\n> [p. 2](Deep%20Paper%20%28v2%29.pdf#page=2&n=2)");
  });

  it("links across folders", () => {
    expect(relativePath("Notes/reading/a.md", "Library/Inbox/a.pdf")).toBe(
      "../../Library/Inbox/a.pdf",
    );
    expect(resolveVaultPath("Notes/reading", "../../Library/a.pdf")).toBe(
      "Library/a.pdf",
    );
    expect(resolveVaultPath("Notes", "../../outside.pdf")).toBeNull();
  });

  it("creates the Highlights heading when it is missing", () => {
    expect(addHighlightToNote("# Paper\n\nIntro\n\n", "> a")).toBe(
      "# Paper\n\nIntro\n\n## Highlights\n\n> a\n",
    );
  });

  it("appends to the end of the Highlights section before the next heading", () => {
    const note = "# Paper\n\n## Highlights\n\n> a\n\n## Thoughts\n\nMine\n";
    expect(addHighlightToNote(note, "> b")).toBe(
      "# Paper\n\n## Highlights\n\n> a\n\n> b\n\n## Thoughts\n\nMine\n",
    );
  });

  it("adds below a task board in the section, never inside it", () => {
    const board =
      "<!-- task-board -->\n## Highlights\n- [ ] a\n\n## Done\n<!-- /task-board -->";
    const note = `${board}\n\n## Highlights\n\n> a\n\n${board}\n`;
    expect(addHighlightToNote(`${note}\n## Next\n`, "> b")).toBe(
      `${note}\n> b\n\n## Next\n`,
    );
    expect(addHighlightToNote(`${board}\n`, "> b")).toBe(
      `${board}\n\n## Highlights\n\n> b\n`,
    );
  });

  it("keeps a comment that looks like a heading with its highlight", () => {
    const at = (page: number) => ({ quote: `q${page}`, page, occurrence: 1 });
    const comment = "# Idea\n#tag\n```sh\n# list\nls\n```";
    const first = formatHighlight(at(1), NOTE, PDF, comment);
    expect(first).toContain("\n\n\\# Idea\n#tag\n```sh\n# list\nls\n```");
    const second = formatHighlight(at(2), NOTE, PDF);
    const note = addHighlightToNote("# Paper\n", first);
    expect(addHighlightToNote(note, second)).toBe(
      `# Paper\n\n## Highlights\n\n${first}\n\n${second}\n`,
    );
  });

  it("parses highlights that point at this PDF only", () => {
    const note = [
      "# Paper",
      "",
      "## Highlights",
      "",
      formatHighlight(
        { quote: "first quote", page: 1, occurrence: 1 },
        NOTE,
        PDF,
        "why",
      ),
      "",
      formatHighlight({ quote: "again", page: 4, occurrence: 2 }, NOTE, PDF),
      "",
      "> a normal quote",
      "",
      "> other [p. 1](other.pdf#page=1)",
    ].join("\n");
    expect(parseHighlights(note, NOTE, PDF)).toEqual([
      { quote: "first quote", page: 1, occurrence: 1 },
      { quote: "again", page: 4, occurrence: 2 },
    ]);
  });
});

describe("quote matching", () => {
  const page =
    "The quick brown fox jumps.\nThe quick  brown\nfox appears twice.";

  it("finds a quote while ignoring whitespace differences", () => {
    const first = findQuote(page, "quick brown fox");
    expect(first && page.slice(first.start, first.end)).toBe("quick brown fox");
    const second = findQuote(page, "quick brown fox", 2);
    expect(second && page.slice(second.start, second.end)).toBe(
      "quick  brown\nfox",
    );
    expect(findQuote(page, "quick brown fox", 3)).toBeNull();
    expect(findQuote(page, "missing words")).toBeNull();
  });

  it("works out which occurrence a selection started at", () => {
    expect(occurrenceAt(page, "quick brown fox", page.indexOf("quick"))).toBe(
      1,
    );
    expect(
      occurrenceAt(page, "quick brown fox", page.lastIndexOf("quick")),
    ).toBe(2);
  });
});

it("reads and updates links with spaces or brackets in the name", () => {
  for (const [link, file] of [
    ["<My file.pdf#page=3>", "My file.pdf"],
    ["a_(b).pdf#page=3", "a_(b).pdf"],
  ]) {
    const note = `> Quote\n> [p. 3](${link})\n`;
    expect(parseHighlights(note, "n.md", file)).toHaveLength(1);
    const moved = relinkFile(
      note,
      { from: "n.md", to: "n.md" },
      { from: file, to: "new.pdf" },
    );
    expect(moved).toContain("(new.pdf#page=3)");
  }
});

describe("colors", () => {
  const PLAIN = { quote: "q", page: 4, occurrence: 1 };
  const block = (text: string) =>
    `# Paper\n\n## Highlights\n\n> q\n> [p. 4](${text})\n\nMy *comment*.  \n`;

  it("writes a color after the page, and none for yellow", () => {
    const link = (color?: "yellow" | "green") =>
      formatHighlight({ ...PLAIN, color }, "p.md", "paper.pdf");
    expect(link("green")).toContain("(paper.pdf#page=4&color=green)");
    expect(link("yellow")).toBe(link());
    expect(
      formatHighlight(
        {
          ...PLAIN,
          occurrence: 2,
          area: { x: 1, y: 2, width: 3, height: 4 },
          color: "blue",
        },
        "p.md",
        "paper.pdf",
      ),
    ).toContain("#page=4&n=2&area=1,2,3,4&color=blue)");
  });

  it("reads colors, and takes a link without a known one as yellow", () => {
    const read = (link: string) =>
      parseHighlights(block(link), "p.md", "paper.pdf");
    expect(read("paper.pdf#page=4&color=pink")).toEqual([
      { ...PLAIN, color: "pink" },
    ]);
    for (const link of [
      "paper.pdf#page=4",
      "paper.pdf#page=4&color=mauve",
      "paper.pdf#page=4&color=yellow",
    ])
      expect(read(link)).toEqual([PLAIN]);
  });

  it("changes only the color in the link and leaves the note as it is", () => {
    const paint = (
      link: string,
      from: "yellow" | "green",
      to: "yellow" | "green" | "blue",
      pdf = "paper.pdf",
    ) =>
      recolorHighlight(
        block(link),
        "p.md",
        pdf,
        from === "yellow" ? PLAIN : { ...PLAIN, color: from },
        to,
      );
    const plain = "paper.pdf#page=4";
    expect(paint(plain, "yellow", "green")).toBe(block(`${plain}&color=green`));
    expect(paint(`${plain}&color=green`, "green", "blue")).toBe(
      block(`${plain}&color=blue`),
    );
    // Back to yellow gives the note from before.
    expect(paint(`${plain}&color=green`, "green", "yellow")).toBe(block(plain));
    expect(paint("paper.pdf#color=green&page=4", "green", "blue")).toBe(
      block("paper.pdf#page=4&color=blue"),
    );
    expect(
      paint("<My $& file.pdf#page=4>", "yellow", "blue", "My $& file.pdf"),
    ).toBe(block("<My $& file.pdf#page=4&color=blue>"));
  });

  it("changes the right one of two that are alike", () => {
    const two = `${block("paper.pdf#page=4")}\n> q\n> [p. 4](paper.pdf#page=4&color=green)\n`;
    const next = recolorHighlight(
      two,
      "p.md",
      "paper.pdf",
      { ...PLAIN, color: "green" },
      "pink",
    );
    expect(next).toBe(two.replace("color=green", "color=pink"));
  });

  it("says so when the note lost the highlight", () => {
    expect(() =>
      recolorHighlight("# Paper\n", "p.md", "paper.pdf", PLAIN, "blue"),
    ).toThrow("no longer has this highlight");
  });

  it("keeps the color when the PDF gets another name", () => {
    expect(
      relinkFile(
        block("paper.pdf#page=4&color=green"),
        { from: "p.md", to: "p.md" },
        { from: "paper.pdf", to: "New name.pdf" },
      ),
    ).toBe(block("New%20name.pdf#page=4&color=green"));
    expect(pdfPageLink("paper.pdf#page=4&color=green")).toEqual({
      path: "paper.pdf",
      page: 4,
    });
  });
});
