import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withBlockId } from "../../shared/note-blocks";
import {
  indexFilePath,
  indexSavedFiles,
  indexVault,
  removeIndexedPath,
} from "./index/indexer";
import { linkMap } from "./link-map";
import { suggestParagraphs } from "./paragraphs";
import { renameInFrontmatter, renameProperty } from "./rename-property";
import { notesInFolder } from "./search";
import { undoEdits } from "./undo-edits";
import { trashUnusedImages, unusedImages } from "./unused-images";

let root: string;
let db: string;
beforeEach(() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-tools-"));
  root = path.join(dir, "vault");
  db = path.join(dir, "index.db");
  fs.mkdirSync(root);
});
afterEach(() => {
  fs.rmSync(path.dirname(root), { recursive: true, force: true });
});
function write(files: Record<string, string>) {
  for (const [name, contents] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
  }
  indexVault(db, root);
}
const read = (name: string) => fs.readFileSync(path.join(root, name), "utf8");
const board = (nodes: object[], edges: object[] = []) =>
  JSON.stringify({ nodes, edges });

describe("paragraphs", () => {
  it("finds paragraphs with every word, own note first", () => {
    write({
      "A.md":
        "# Harbor\n\nThe harbor opens in May.\n\n- Harbor list item ^abc123",
      "B.md":
        "---\ntags: [x]\n---\n\nWe reach the harbor\nby boat in May.\n\nNothing.",
    });
    expect(suggestParagraphs(db, "harbor may", "A.md")).toEqual([
      {
        path: "A.md",
        title: "Harbor",
        from: 2,
        text: "The harbor opens in May.",
        link: "",
      },
      {
        path: "B.md",
        title: "B",
        from: expect.any(Number),
        text: "We reach the harbor\nby boat in May.",
        link: "B",
      },
    ]);
    expect(suggestParagraphs(db, "list item", "A.md")[0]).toMatchObject({
      id: "abc123",
      text: "Harbor list item",
    });
  });

  it("names one paragraph and leaves the rest of the file", () => {
    const source =
      "---\nx: 1\n---\r\n\r\nSame\r\n\r\nSame  \r\nsecond line\r\n\r\nSame\r\n";
    const last = withBlockId(source, { text: "Same", from: 6 }, "abcdef");
    expect(last.contents).toBe(source.replace(/Same\r\n$/, "Same ^abcdef\r\n"));
    expect(
      withBlockId(last.contents, { text: "Same", from: 6 }, "zzzzzz"),
    ).toMatchObject({ id: "abcdef", contents: last.contents });
    expect(() => withBlockId(source, { text: "Gone", from: 0 })).toThrow(
      "Nothing was written",
    );
  });
});

describe("link map", () => {
  it("joins notes and boards and leaves out hidden places", () => {
    write({
      "A.md": "[[B]] and [[B]] and [[Missing]]",
      "B.md": "[[A]]",
      "Lone.md": "text",
      "Templates/T.md": "[[A]]",
      "Private/P.md": "[[A]]",
      "Archive/Old.md": "[[A]]",
      "Plan.canvas": board([
        { id: "1", type: "file", file: "B.md" },
        { id: "2", type: "text", text: "See [[Lone]]" },
      ]),
      "Broken.canvas": "{",
    });
    const map = linkMap(db, ["Private"], "Templates");
    expect(map.nodes.map(({ path }) => path).sort()).toEqual([
      "A.md",
      "B.md",
      "Broken.canvas",
      "Lone.md",
      "Plan.canvas",
    ]);
    expect(
      map.links
        .map(([a, b]) => [map.nodes[a].path, map.nodes[b].path].sort().join())
        .sort(),
    ).toEqual(["A.md,B.md", "B.md,Plan.canvas", "Lone.md,Plan.canvas"]);
    // A board is not a note.
    expect(notesInFolder(db, "all").map(({ path }) => path)).not.toContain(
      "Plan.canvas",
    );
  });

  it("follows changes of a board", () => {
    write({ "A.md": "a", "P.canvas": board([]) });
    fs.writeFileSync(
      path.join(root, "P.canvas"),
      board([{ id: "1", type: "file", file: "A.md" }]),
    );
    indexFilePath(db, root, "P.canvas");
    expect(linkMap(db).links).toHaveLength(1);
    removeIndexedPath(db, "P.canvas");
    expect(linkMap(db)).toMatchObject({ nodes: [{ path: "A.md" }], links: [] });
  });
});

describe("property names", () => {
  it("indexes many changed notes at one time", () => {
    write({
      "A.md": "---\nstage: a\n---\n[[B]] [[New]]",
      "B.md": "---\nstage: b\n---\n",
    });
    const { changed } = renameProperty(root, db, "stage", "status");
    fs.writeFileSync(path.join(root, "New.md"), "# New");
    indexSavedFiles(db, root, [...changed, "../outside.md", "New.md"]);
    expect(renameProperty(root, db, "status", "stage").changed).toEqual([
      "A.md",
      "B.md",
    ]);
    expect(linkMap(db).links).toHaveLength(2);
    // A note that is gone leaves the index in the same way.
    fs.rmSync(path.join(root, "B.md"));
    indexSavedFiles(db, root, ["A.md", "B.md"]);
    expect(
      linkMap(db)
        .nodes.map((node) => node.path)
        .sort(),
    ).toEqual(["A.md", "New.md"]);
  });

  it("changes only the name", () => {
    const source =
      "---\n# mine\nstage:   draft # why\nother: {stage: 1}\n---\nstage: text\n";
    expect(renameInFrontmatter(source, "stage", "status")).toBe(
      source.replace("\nstage:   draft", "\nstatus:   draft"),
    );
    expect(renameInFrontmatter('---\n"a b": 1\n---\n', "a b", "yes")).toBe(
      '---\n"yes": 1\n---\n'.replace('"yes"', "yes"),
    );
    expect(renameInFrontmatter("text", "a", "b")).toBeNull();
  });

  it("reports notes that have the new name, and undoes", () => {
    const a = "---\nstage: a\n---\n";
    write({
      "A.md": a,
      "B.md": "---\nstage: b\nstatus: c\n---\n",
      "C.md": "---\nstage: c\n---\n",
      "D.md": "stage: none",
    });
    const result = renameProperty(root, db, "stage", "status");
    expect(result).toMatchObject({
      changed: ["A.md", "C.md"],
      taken: ["B.md"],
      failed: [],
    });
    expect(read("A.md")).toBe("---\nstatus: a\n---\n");
    expect(read("B.md")).toContain("stage: b");
    fs.writeFileSync(path.join(root, "C.md"), "changed since");
    expect(undoEdits(root, result.undo ?? "")).toMatchObject({
      changed: ["A.md"],
      failed: ["C.md"],
    });
    expect(read("A.md")).toBe(a);
    expect(read("C.md")).toBe("changed since");
    expect(() => undoEdits(root, result.undo ?? "")).toThrow("Undo expired");
    expect(() => renameProperty(root, db, "tags", "labels")).toThrow("tags");
    expect(() => renameProperty(root, db, "stage", "a: b")).toThrow("colons");
  });
});

describe("unused images", () => {
  const image = "png";
  it("reads names as Markdown and boards write them", () => {
    write({
      "my_image.png": image,
      "a&b.png": image,
      "cafe\u0301.png": image,
      "board_é.png": image,
      "free.png": image,
      "A.md": "![](my\\_image.png) ![](a&amp;b.png) ![](caf\u00e9.png)",
      "P.canvas":
        '{"nodes":[{"type":"text","text":"![](board\\\\_\\u00e9.png)"}]}',
    });
    expect(unusedImages(root).map(({ path }) => path)).toEqual(["free.png"]);
  });

  it("reads files of any size, also at the end of a part", () => {
    const part = 4 * 1024 * 1024;
    write({
      "split.png": image,
      "last.png": image,
      "free.png": image,
      "big.csv": `${"x".repeat(part - 5)} split.png ${"y".repeat(26 * 1024 * 1024)}\nlast.png`,
    });
    expect(unusedImages(root).map(({ path }) => path)).toEqual(["free.png"]);
  });

  it("reads one very long line about as fast as many short ones", () => {
    const seconds = (end: string) => {
      const item = `{"text":"${"word ".repeat(60)}","image":"a/photo.jpg"},${end}`;
      write({ "free.png": image, "export.json": item.repeat(8_000) });
      const start = performance.now();
      expect(unusedImages(root).map(({ path }) => path)).toEqual(["free.png"]);
      return (performance.now() - start) / 1000;
    };
    const lines = seconds("\n");
    // Going back to the start of the line each time took ten times as long.
    expect(seconds("")).toBeLessThan(lines * 4 + 0.3);
  });

  it("keeps every image that something names", async () => {
    write({
      "assets/note.png": image,
      "assets/my photo.png": image,
      "assets/board.JPG": image,
      "assets/über.webp": image,
      "assets/journal.png": image,
      "assets/issue.png": image,
      "assets/free.png": image,
      "assets/also free.gif": image,
      "assets/50% done.png": image,
      ".git/x.png": image,
      "A.md": "![](assets/note.png)\n![[50% done.png|300]]",
      "B.md": "![](<assets/my photo.png>) ![](%C3%BCber.webp)",
      "P.canvas": board([{ id: "1", type: "file", file: "assets/board.JPG" }]),
      ".copper/journal/2026/a.md": "![](../../../assets/journal.png)",
      ".copper/tasks/issues/X-1.md": "![](assets/issue.png)",
    });
    expect(unusedImages(root)).toEqual([
      { path: "assets/also free.gif", size: 3 },
      { path: "assets/free.png", size: 3 },
    ]);
    // A note starts to use one while the list is open.
    fs.writeFileSync(path.join(root, "C.md"), "![[free.png]]");
    const trash = vi.fn(async (absolute: string) => fs.rmSync(absolute));
    expect(
      await trashUnusedImages(
        root,
        ["assets/free.png", "assets/also free.gif", "A.md"],
        trash,
      ),
    ).toEqual({
      trashed: ["assets/also free.gif"],
      kept: ["assets/free.png", "A.md"],
      locked: [],
    });
    expect(trash).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(path.join(root, "A.md"))).toBe(true);
  });
});
