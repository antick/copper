import { describe, expect, it } from "vitest";
import {
  entriesOf,
  kindOfValue,
  matchingPlaces,
  readData,
  shortValue,
  withoutComments,
} from "@/features/data-files/data-value";
import { attachmentPlace } from "@/features/editor/attachment-place";
import {
  emptySketchNote,
  sketchJson,
  withSketchJson,
} from "@/features/sketch/sketch-note";
import {
  amountOf,
  compareCells,
  guessDelimiter,
  parseCsv,
  withCell,
  withColumn,
  withoutColumn,
  withRow,
  writeCsv,
} from "../../../shared/csv";
import { findVaultFile } from "../../../shared/find-vault-file";

const read = (text: string) => parseCsv(text, guessDelimiter(text));

describe("CSV", () => {
  it("writes a file back exactly when nothing changed", () => {
    for (const text of [
      "",
      "a,b\n1,2",
      'a,"b"\n"x ""y"" z","two\nlines"\n',
      "a;b;c\n1,5;2;\n;;\n",
      "one\n\n\ntwo\n",
      'odd"quote,"open',
      '"a"tail,b\n',
    ])
      expect(writeCsv(read(text))).toBe(text);
  });
  it("tells the separator from decimal commas", () => {
    for (const [text, sign] of [
      ["a;b;c\n1,5;2,5;3,5\n", ";"],
      ["a;b;c\n1,5;2,5\n1,5;2,5;3,5;4,5\n", ";"],
      ["1,5;2,5;3,5\n2,5;3,5;4,5", ";"],
      ["a\tb\n1,5\t2,5", "\t"],
      ["a,b\nx;y;z,1\n", ","],
      ['a,b\n"1;2;3;4",5\n', ","],
      ["just text", ","],
      ["", ","],
    ] as const)
      expect(guessDelimiter(text), text).toBe(sign);
    // The last line of the sample can be cut off anywhere.
    expect(guessDelimiter(`a;b\n${"1,5;2,5\n".repeat(800)}`)).toBe(";");
  });
  it("changes one cell and leaves the quotes of the others", () => {
    const table = read('"a",b\n"1",2\n');
    expect(writeCsv(withCell(table, 1, 1, "x, y"))).toBe('"a",b\n"1","x, y"\n');
    expect(writeCsv(withCell(table, 1, 3, 'say "hi"'))).toBe(
      '"a",b\n"1",2,,"say ""hi"""\n',
    );
  });
  it("adds and removes rows and columns", () => {
    const table = read("a,b\n1,2\n");
    expect(writeCsv(withRow(table, 1))).toBe("a,b\n,\n1,2\n");
    expect(writeCsv(withColumn(table, 1, "new"))).toBe("a,new,b\n1,,2\n");
    expect(writeCsv(withoutColumn(table, 0))).toBe("b\n2\n");
  });
  it("sorts amounts as numbers and keeps empty cells last", () => {
    const values = ["10", "", "9", "1,234.5", "-3"];
    expect([...values].sort(compareCells)).toEqual([
      "-3",
      "9",
      "10",
      "1,234.5",
      "",
    ]);
    expect(["1.234,5", "1,234", "1,5", "12 %"].map(amountOf)).toEqual([
      1234.5, 1234, 1.5, 12,
    ]);
  });
});

describe("data trees", () => {
  it("reads JSON, JSON with comments and YAML", () => {
    expect(readData("a.json", '{"a":1}')).toEqual({ a: 1 });
    expect(readData("a.yaml", "a:\n  - 1\n")).toEqual({ a: [1] });
    expect(
      JSON.parse(
        withoutComments('{"u":"http://x,]", // no\n"b":[1,2,], /* c */}'),
      ),
    ).toEqual({ u: "http://x,]", b: [1, 2] });
    expect(() => readData("a.json", "{")).toThrow();
  });
  it("shows long numbers with the digits of the file", () => {
    const long = "1234567890123456789";
    for (const [path, text] of [
      ["a.json", `{"id":${long},"n":0.98765432109876543211,"k":100.0}`],
      ["a.jsonc", `{"id":${long},"n":0.98765432109876543211,"k":100.0,}`],
      ["a.yaml", `id: ${long}\nn: 0.98765432109876543211\nk: 100.0\n`],
    ]) {
      const value = readData(path, text) as Record<string, unknown>;
      expect(shortValue(value.id), path).toBe(long);
      expect(shortValue(value.n), path).toBe("0.98765432109876543211");
      expect(value.k, path).toBe(100);
      expect(kindOfValue(value.id), path).toBe("number");
      expect([...matchingPlaces(value, long)], path).toEqual(["id"]);
      expect(JSON.stringify(value), path).toContain(long);
    }
    expect(readData("a.yaml", `${long}: x\nb: 0x10\n`)).toEqual({
      [long]: "x",
      b: 16,
    });
    expect(() => readData("a.yaml", "a: [1")).toThrow();
  });
  it("addresses values and finds them", () => {
    const value = { list: [{ "a b": "Tea" }], n: null };
    expect(entriesOf(value.list, "list")[0].place).toBe("list[0]");
    expect(entriesOf(value.list[0], "list[0]")[0].place).toBe('list[0]["a b"]');
    expect([...matchingPlaces(value, "tea")]).toEqual([
      'list[0]["a b"]',
      "list[0]",
      "list",
    ]);
  });
});

describe("sketches in notes", () => {
  const scene = (text: string) =>
    JSON.stringify({
      type: "excalidraw",
      elements: [{ type: "text", id: "t1", text }],
    });
  it("keeps the text around a drawing and lists its words", () => {
    const start = emptySketchNote().replace(
      "# Excalidraw Data",
      "My own words\n\n# Excalidraw Data",
    );
    const next = withSketchJson("a.excalidraw.md", start, scene("Hello"));
    expect(next).toContain("My own words");
    expect(next).toContain("Hello ^t1");
    expect(JSON.parse(sketchJson("a.excalidraw.md", next))).toEqual(
      JSON.parse(scene("Hello")),
    );
    const again = withSketchJson("a.excalidraw.md", next, scene("Bye $& $1"));
    expect(again).toContain("Bye $& $1 ^t1");
    expect(again).not.toContain("Hello");
  });
  it("reads and writes packed drawings", () => {
    const packed = emptySketchNote().replace(
      /```json\n[\s\S]*?\n```/,
      "```compressed-json\n\n```",
    );
    const next = withSketchJson("a.excalidraw.md", packed, scene("Packed"));
    expect(next).toContain("```compressed-json\n");
    expect(next.match(/type/g)).toBeNull();
    expect(sketchJson("a.excalidraw.md", next)).toBe(scene("Packed"));
  });
  it.each([
    ["code", 'Send:\n```json\n{"a":1}\n```'],
    ["a drawing", '## Drawing\n```json\n{"a":1}\n```\n%%'],
    ["open code", "## Drawing\n```json\n{"],
    ["a heading", "Plan\n## Next\n%% more"],
  ])("keeps every change when a text looks like %s", (_name, text) => {
    const two = (last: string) =>
      JSON.stringify({
        type: "excalidraw",
        elements: [
          { type: "text", id: "t1", text },
          { type: "text", id: "t2", text: last },
        ],
      });
    const path = "a.excalidraw.md";
    for (const empty of [
      emptySketchNote(),
      emptySketchNote().replace(
        /```json\n[\s\S]*?\n```/,
        "```compressed-json\n\n```",
      ),
    ]) {
      let note = empty.replace(
        "%%\n",
        "## Embedded Files\nab: [[a.png]]\n\n%%\n",
      );
      for (const last of ["one", "two", "three"]) {
        note = withSketchJson(path, note, two(last));
        expect(JSON.parse(sketchJson(path, note))).toEqual(
          JSON.parse(two(last)),
        );
        expect(note.split("^t1")).toHaveLength(2);
        expect(note.split("^t2")).toHaveLength(2);
        expect(note).toContain(`${last} ^t2\n`);
        expect(note).toContain("\n## Embedded Files\nab: [[a.png]]\n\n%%\n");
      }
      note = withSketchJson(path, note, scene("Last"));
      expect(note).not.toContain("three");
    }
  });
  it("leaves plain sketch files alone", () => {
    expect(sketchJson("a.excalidraw", "{}")).toBe("{}");
    expect(withSketchJson("a.excalidraw", "old", "{}")).toBe("{}");
    expect(() => sketchJson("a.excalidraw.md", "no drawing")).toThrow(
      /no drawing/,
    );
  });
});

it("fills in the attachment folder for a note", () => {
  expect(attachmentPlace("attachments", "a/b.md")).toBe("attachments");
  expect(attachmentPlace("files/{note}", "a/Plan 1?.md")).toBe("files/Plan 1");
  expect(attachmentPlace("{folder}/images", "a/b/c.md")).toBe("a/b/images");
  expect(attachmentPlace("{folder}/images", "c.md")).toBe("images");
  expect(attachmentPlace("{folder}/images", "US$$ $' x/a.md")).toBe(
    "US$$ $' x/images",
  );
  expect(attachmentPlace("{note}", "Cost $& more.md")).toBe("Cost $& more");
  expect(attachmentPlace("{folder}", "c.md")).toBe("attachments");
});

it("finds the file that an embed names", () => {
  const files = ["a/x.pdf", "x.pdf", "deep/er/y z.mp3"];
  expect(findVaultFile(files, "a/n.md", "x.pdf")).toBe("a/x.pdf");
  expect(findVaultFile(files, "n.md", "x.pdf")).toBe("x.pdf");
  expect(findVaultFile(files, "n.md", "Y z.mp3")).toBe("deep/er/y z.mp3");
  expect(findVaultFile(files, "n.md", "er/y z.mp3")).toBe("deep/er/y z.mp3");
  expect(findVaultFile(files, "n.md", "no.mp3")).toBeUndefined();
  // Signs with a meaning in addresses are only signs in a name.
  const odd = ["a/plan #2.png", "plan #2.png", "a/why? 100%.png"];
  expect(findVaultFile(odd, "n.md", "plan #2.png")).toBe("plan #2.png");
  expect(findVaultFile(odd, "a/n.md", "plan #2.png")).toBe("a/plan #2.png");
  expect(findVaultFile(odd, "a/n.md", "why? 100%.png")).toBe("a/why? 100%.png");
});
