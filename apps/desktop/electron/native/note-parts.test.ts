import { describe, expect, it } from "vitest";
import {
  addPart,
  indentPart,
  movePart,
  noteParts,
  removePart,
  renamePart,
  siblingOf,
} from "../../shared/note-parts";

const BOOK = `---
combined: true
---
# Book

- [[Start]]
- [[Middle|The middle]]
  - [[Middle/One]]
    Notes about one.
  - Ideas to write
- [[End]]

After the list.
`;
const outline = (contents: string) =>
  noteParts(contents).map(
    ({ depth, label, target }) =>
      `${"  ".repeat(depth)}${label}${target ? "" : "?"}`,
  );

describe("parts of a long document", () => {
  it("reads links, names and plans", () => {
    expect(outline(BOOK)).toEqual([
      "Start",
      "The middle",
      "  One",
      "  Ideas to write?",
      "End",
    ]);
    expect(noteParts(BOOK)[2]?.target).toBe("Middle/One");
    expect(noteParts("```\n- [[No]]\n```\n- [[Yes]]\n")).toHaveLength(1);
  });

  it("moves a part with its children and keeps the other text", () => {
    const next = movePart(BOOK, 1, 4, "after");
    expect(outline(next)).toEqual([
      "Start",
      "End",
      "The middle",
      "  One",
      "  Ideas to write?",
    ]);
    expect(next).toContain("    Notes about one.\n");
    expect(next.endsWith("\n\nAfter the list.\n")).toBe(true);
    expect(movePart(next, 2, 1, "before")).toBe(BOOK);
    // A part can't go into itself.
    expect(movePart(BOOK, 1, 2, "before")).toBe(BOOK);
  });

  it("moves a part out of its parent and into another one", () => {
    expect(outline(movePart(BOOK, 2, 0, "before"))[0]).toBe("One");
    expect(outline(indentPart(BOOK, 4, 1)).at(-1)).toBe("  End");
    expect(outline(indentPart(BOOK, 2, -1))).toEqual([
      "Start",
      "The middle",
      "  Ideas to write?",
      "One",
      "End",
    ]);
    expect(indentPart(BOOK, 0, 1)).toBe(BOOK);
    const parts = noteParts(BOOK);
    expect(siblingOf(parts, 1, 1)).toBe(4);
    expect(siblingOf(parts, 2, -1)).toBe(-1);
  });

  it("adds, names and removes a part", () => {
    expect(outline(addPart(BOOK, "[[Notes]]")).at(-1)).toBe("Notes");
    expect(addPart(BOOK, "[[Notes]]")).toContain("- [[End]]\n- [[Notes]]\n\n");
    expect(addPart("1. [[A]]\n", "[[B]]")).toBe("1. [[A]]\n2. [[B]]\n");
    expect(addPart("# Book\n", "[[A]]")).toBe("# Book\n\n- [[A]]\n");
    expect(outline(renamePart(BOOK, 3, "[[Ideas]]"))[3]).toBe("  Ideas");
    expect(outline(removePart(BOOK, 1))).toEqual([
      "Start",
      "One",
      "Ideas to write?",
      "End",
    ]);
  });

  it("keeps Windows line ends", () => {
    const source = "- [[A]]\r\n- [[B]]\r\n";
    expect(movePart(source, 1, 0, "before")).toBe("- [[B]]\r\n- [[A]]\r\n");
    expect(renamePart(source, 0, "[[C]]")).toBe("- [[C]]\r\n- [[B]]\r\n");
  });
});
