import { describe, expect, it } from "vitest";
import { findCalculations } from "../../../shared/calculate";

/** The answer of the last line. */
const answer = (...lines: string[]) =>
  findCalculations(lines).find(({ line }) => line === lines.length - 1)?.answer;

describe("sums", () => {
  it.each([
    ["120 * 3 =", "360"],
    ["2 + 3 * 4 =", "14"],
    ["(2 + 3) * 4 =", "20"],
    ["-2^2 =", "-4"],
    ["2^3^2 =", "512"],
    ["0.1 + 0.2 =", "0.3"],
    ["10 / 4 =", "2.5"],
    ["7 × 6 ÷ 2 − 1 =", "20"],
    ["2 \\* 3 \\* 4 =", "24"],
    ["1,200 * 12 =", "14,400"],
    ["1200 * 12 =", "14400"],
    ["max(1,200) + 0 =", "200"],
    ["sqrt(81) =", "9"],
    ["round(10 / 3, 2) =", "3.33"],
    ["avg(2, 4, 9) =", "5"],
    ["2 * pi =", "6.28318530718"],
    ["20% of 150 =", "30"],
    ["200 + 10% =", "220"],
    ["200 - 10% =", "180"],
    ["10% + 5% =", "15%"],
    ["$100 * 3 =", "$300"],
    ["$100 / 3 =", "$33.33"],
    ["$100 + 20 =", "$120"],
    ["$5 - $8 =", "-$3"],
  ])("%s %s", (line, expected) => expect(answer(line)).toBe(expected));

  it.each([
    ["5 km to mi =", "3.10685596119 mi"],
    ["5 in to cm =", "12.7 cm"],
    ["5 cm in in =", "1.96850393701 in"],
    ["100 °C to °F =", "212 °F"],
    ["-40 C to F =", "-40 F"],
    ["1 h + 30 min =", "1.5 h"],
    ["90 min in h =", "1.5 h"],
    ["6 GB / 2 MB =", "3000"],
    ["3 kg * 2 =", "6 kg"],
  ])("%s %s", (line, expected) => expect(answer(line)).toBe(expected));

  it.each([
    "=",
    "42 =",
    "x =",
    "2 + =",
    "(2 + 3 =",
    "1 / 0 =",
    "2 km * 3 km =",
    "2 km + 3 kg =",
    "$5 + €5 =",
    "20 °C + 5 °C =",
    "2 + 3 km =",
    "2026-12-25 =",
    "E = mc^2",
    "a == b",
    "x + 1 =",
    "constructor + 1 =",
    "toString(1) =",
    "alert(1) =",
    `${"1 + ".repeat(200)}1 =`,
  ])("leaves %s alone", (line) => expect(answer(line)).toBeUndefined());
});

describe("names", () => {
  it("uses the closest line above, or one below", () => {
    expect(answer("Days = 3", "Days * 100 =")).toBe("300");
    expect(answer("Days = 3", "Days = 4", "Days * 100 =")).toBe("400");
    expect(findCalculations(["Days * 2 =", "Days = 3"])[0].answer).toBe("6");
  });

  it("names a sum and shows it", () => {
    expect(answer("Rent = 100 * 12 =")).toBe("1200");
    expect(answer("Rent = 100 * 12 = 1200", "Rent + 1 =")).toBe("1201");
    expect(answer("Fee = $20", "Trip = Fee * 3", "- [ ] Trip + $1 =")).toBe(
      "$61",
    );
  });

  it("stops at names that need each other", () => {
    expect(answer("a = b + 1", "b = a + 1", "a + 1 =")).toBeUndefined();
    expect(answer("a = 1", "a = a + 1", "a + 1 =")).toBe("3");
  });

  it("ends for a very long chain", () => {
    const chain = Array.from({ length: 5000 }, (_, n) => `v${n} = v${n + 1}`);
    expect(answer(...chain, "v0 + 1 =")).toBeUndefined();
  });
});

describe("places", () => {
  it("finds the answer after list marks and labels", () => {
    const line = "  - [ ] Rent: 100 * 2 = 200 ";
    expect(findCalculations([line])).toEqual([
      { line: 0, from: 24, to: 27, written: "200", answer: "200" },
    ]);
    expect(line.slice(24, 27)).toBe("200");
  });

  it("works below a divider that starts the note", () => {
    expect(answer("---", "Text", "1 + 1 =")).toBe("2");
  });

  it("leaves out properties and code", () => {
    expect(
      findCalculations(["---", "a = 1 + 1 =", "---", "```", "1 + 1 =", "```"]),
    ).toEqual([]);
  });
});
