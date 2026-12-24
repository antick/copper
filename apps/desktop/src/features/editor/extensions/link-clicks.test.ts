import { describe, expect, it } from "vitest";
import { linkAt } from "@/features/editor/extensions/link-clicks";

describe("linkAt", () => {
  const line =
    "See [the paper](papers/a%20b.pdf#page=3), [[Architecture|arch]] and https://example.com/x.";

  it("finds Markdown, wiki and bare links under the column", () => {
    expect(linkAt(line, line.indexOf("the paper"))).toEqual({
      kind: "path",
      target: "papers/a%20b.pdf#page=3",
    });
    expect(linkAt(line, line.indexOf("Architecture"))).toEqual({
      kind: "wiki",
      target: "Architecture",
    });
    expect(linkAt(line, line.indexOf("example"))).toEqual({
      kind: "url",
      target: "https://example.com/x",
    });
    expect(linkAt(line, 1)).toBeNull();
  });

  it("opens web links but ignores images, embeds, anchors and other schemes", () => {
    expect(linkAt("[site](https://a.dev)", 2)).toEqual({
      kind: "url",
      target: "https://a.dev",
    });
    expect(linkAt("![alt](image.png)", 3)).toBeNull();
    expect(linkAt("![[embed]]", 4)).toBeNull();
    expect(linkAt("[top](#intro)", 2)).toBeNull();
    expect(linkAt("[run](javascript:alert(1))", 2)).toBeNull();
    expect(linkAt("[mail](mailto:a@b.c)", 2)).toBeNull();
  });
});

it("finds links with spaces or brackets in the name", () => {
  expect(linkAt("[x](<My file.pdf#page=2>)", 5)).toEqual({
    kind: "path",
    target: "My file.pdf#page=2",
  });
  expect(linkAt("([x](notes_(old).md) y)", 5)).toEqual({
    kind: "path",
    target: "notes_(old).md",
  });
  expect(linkAt('[x](a.md "Title")', 5)?.target).toBe("a.md");
});
