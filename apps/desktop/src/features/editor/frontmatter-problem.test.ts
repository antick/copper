import { describe, expect, it } from "vitest";
import { findFrontmatterProblem } from "@/features/editor/frontmatter-problem";

describe("findFrontmatterProblem", () => {
  it("accepts notes without frontmatter and valid frontmatter", () => {
    expect(findFrontmatterProblem("# Title\n")).toBeNull();
    expect(findFrontmatterProblem("---\ntype: essay\n---\nBody\n")).toBeNull();
    expect(findFrontmatterProblem("---\n---\nBody\n")).toBeNull();
  });

  it("reports yaml syntax errors with the file line", () => {
    expect(
      findFrontmatterProblem("---\ntitle: ok\nbad: b: c\n---\nBody\n"),
    ).toEqual({
      line: 3,
      reason: "Nested mappings are not allowed in compact mappings.",
    });
  });

  it("reports duplicate keys", () => {
    expect(findFrontmatterProblem("---\na: 1\na: 2\n---\n")).toEqual({
      line: 3,
      reason: "Map keys must be unique.",
    });
  });

  it("reports a missing closing line on line 1", () => {
    expect(findFrontmatterProblem("---\ntitle: x\nBody\n")).toEqual({
      line: 1,
      reason: "The closing --- line is missing.",
    });
  });
});
