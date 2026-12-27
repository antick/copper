import { describe, expect, it } from "vitest";
import { type PageText, pageLines } from "@/features/library/pdf-lines";

const PAGE = { width: 600, height: 800, transform: [1, 0, 0, -1, 0, 800] };

/** Text at a place from the top left corner, 10 points high. */
const at = (
  str: string,
  left: number,
  top: number,
  width: number,
  more: { size?: number; dir?: string; transform?: number[] } = {},
) => ({
  str,
  dir: more.dir ?? "ltr",
  width,
  height: more.size ?? 10,
  transform: more.transform ?? [
    more.size ?? 10,
    0,
    0,
    more.size ?? 10,
    left,
    800 - top - 8,
  ],
  fontName: "f",
});
type Item = ReturnType<typeof at>;

/** The text of each line, found by the items inside its box. */
function read(items: Item[], page = PAGE) {
  return pageLines({ items } as PageText, page).map((line) =>
    items
      .filter((item) => {
        const x = item.transform[4] + 1;
        const y = 800 - item.transform[5] - 3;
        return (
          x >= line.left * 600 &&
          x <= (line.left + line.width) * 600 &&
          y >= line.top * 800 &&
          y <= (line.top + line.height) * 800
        );
      })
      .map(({ str }) => str)
      .join(" "),
  );
}
const column = (name: string, left: number, top: number, count = 5) =>
  Array.from({ length: count }, (_, index) =>
    at(`${name}${index + 1}`, left, top + index * 14, 240),
  );

describe("lines of a page", () => {
  it("joins the words of a line, whatever order the file has", () => {
    const items = [
      at("second", 50, 64, 200),
      at("line", 86, 50, 30),
      at("First", 50, 50, 32),
      at("2", 118, 47, 4, { size: 5 }),
    ];
    expect(read(items)).toEqual(["line First 2", "second"]);
    const [line] = pageLines({ items } as PageText, PAGE);
    expect(line.left).toBeCloseTo(50 / 600);
    expect(line.left + line.width).toBeCloseTo(122 / 600);
  });

  it("reads down one column and then the next", () => {
    // Rows of the two columns do not have to be level.
    const items = [...column("R", 320, 103), ...column("L", 50, 100)];
    expect(read(items)).toEqual(
      ["L1", "L2", "L3", "L4", "L5"].concat("R1", "R2", "R3", "R4", "R5"),
    );
  });

  it("parts the columns at a title or a figure across the page", () => {
    const items = [
      at("Title", 120, 40, 360, { size: 18 }),
      ...column("A", 50, 80, 3),
      ...column("B", 320, 80, 3),
      at("Caption", 100, 300, 400),
      ...column("C", 50, 330, 3),
      ...column("D", 320, 330, 3),
      at("7", 296, 760, 8),
    ];
    expect(read(items)).toEqual(
      "Title A1 A2 A3 B1 B2 B3 Caption C1 C2 C3 D1 D2 D3 7".split(" "),
    );
  });

  it("reads three columns, also when the last one ends early", () => {
    const three = (name: string, left: number, count: number) =>
      column(name, left, 100, count).map((item) => ({ ...item, width: 160 }));
    const items = [
      ...three("A", 40, 4),
      ...three("B", 220, 4),
      ...three("C", 400, 1),
    ];
    expect(read(items)).toEqual("A1 A2 A3 A4 B1 B2 B3 B4 C1".split(" "));
  });

  it("starts on the right in a language that is written that way", () => {
    const items = [...column("L", 50, 100, 3), ...column("R", 320, 100, 3)].map(
      (item) => ({ ...item, dir: "rtl" }),
    );
    expect(read(items)).toEqual("R1 R2 R3 L1 L2 L3".split(" "));
  });

  it("keeps the rows of a table whole", () => {
    const items = [1, 2, 3, 4].flatMap((row) => [
      at(`Pool${row}`, 50, row * 20, 40),
      at(`${row}m`, 250, row * 20, 20),
      at("wet", 450, row * 20, 20),
    ]);
    expect(read(items)).toEqual(
      [1, 2, 3, 4].map((row) => `Pool${row} ${row}m wet`),
    );
  });

  it("leaves out blanks, text on its side and text off the page", () => {
    const items = [
      at(" ", 50, 50, 10),
      at("stamp", 0, 0, 200, { transform: [0, 10, -10, 0, 20, 300] }),
      at("hidden", 700, 60, 50),
      at("read", 50, 80, 50),
    ];
    expect(read(items)).toEqual(["read"]);
  });

  it("follows a page that is turned", () => {
    // A page on its side: text that runs up the sheet is level on screen.
    const turned = {
      width: 800,
      height: 600,
      transform: [0, 1, 1, 0, 0, 0],
    };
    const text = at("x", 0, 0, 100, { transform: [0, 10, -10, 0, 60, 50] });
    const [line] = pageLines({ items: [text] } as PageText, turned);
    expect(line).toMatchObject({ left: 50 / 800, width: 100 / 800 });
    expect(line.top).toBeCloseTo((60 - 8) / 600);
  });

  it("has no lines for a scanned page", () => {
    expect(pageLines({ items: [] }, PAGE)).toEqual([]);
    expect(
      pageLines({ items: [{ type: "beginMarkedContent" }] }, PAGE),
    ).toEqual([]);
  });
});
