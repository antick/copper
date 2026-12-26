import { describe, expect, it } from "vitest";
import {
  calculateBlocks,
  findCalcBlocks,
  findCalculations,
  isFormula,
  withAnswers,
} from "../../../shared/calculate";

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

describe("natural amounts", () => {
  it.each([
    ["10% off 250 =", "225"],
    ["5% on $200 =", "$210"],
    ["15 as % of 60 =", "25%"],
    ["250 g as a % of 1 kg =", "25%"],
    ["5k + 1 =", "5001"],
    ["2M / 4 =", "500000"],
    ["$3 million / 2 =", "$1500000"],
    ["$25/h * 8 h =", "$200"],
    ["8 h * $25 per h =", "$200"],
    ["60 km/h * 45 min =", "45 km"],
    ["100 km / 2 h =", "50 km/h"],
    ["100 km / (50 km/h) =", "2 h"],
    ["3/day * 2 weeks =", "42"],
    ["$20/h + $5/h =", "$25/h"],
    ["36 km/h in m/s =", "10 m/s"],
    ["$25/h in $/day =", "$600/day"],
    ["255 in hex =", "0xFF"],
    ["10 in binary =", "0b1010"],
    ["0xff + 1 =", "256"],
    ["8 in octal =", "0o10"],
    ["0b101 in decimal =", "5"],
    ["$100 in EUR @ 0.9 =", "90 EUR"],
    ["100 USD + $5 =", "105 USD"],
  ])("%s %s", (line, expected) => expect(answer(line)).toBe(expected));

  it.each([
    "2.5 in hex =",
    "$100 in EUR =",
    "$25/h * 2 kg =",
    "$25/h + $5 =",
    "20 C / h =",
    "0xzz + 1 =",
    "5 kilo =",
    "10% off 5% =",
  ])("leaves %s alone", (line) => expect(answer(line)).toBeUndefined());

  it("reads names of several words", () => {
    expect(
      answer("Hourly rate = $25", "Hourly rate late = 3", "Hourly rate * 2 ="),
    ).toBe("$50");
    expect(answer("distance = 5 km", "distance in mi = 3.1 mi")).toBe(
      "3.10685596119 mi",
    );
    // A name wins over the unit of a rate.
    expect(answer("h = 4", "$100 / h =")).toBe("$25");
  });
});

describe("calculation blocks", () => {
  const block = (...lines: string[]) =>
    calculateBlocks(["```calc", ...lines, "```"])[0];
  const answers = (...lines: string[]) =>
    block(...lines).lines.map((line) => line.answer);

  it("answers each line and leaves words out", () => {
    expect(
      answers(
        "# Trip",
        "Hotel: $140 * 3",
        "Food = $80 // each day",
        "// Food * 2",
        "call the hotel",
        "Food * 3 =",
      ),
    ).toEqual([undefined, "$420", "$80", undefined, undefined, "$240"]);
  });

  it("adds the lines above up to a blank line and never adds totals", () => {
    expect(
      answers(
        "$10",
        "$20",
        "$30",
        "Tax = 8%",
        "total",
        "average",
        "total + 10%",
        "",
        "2 km",
        "500 m",
        "Way = sum",
        "Way * 2",
        "",
        "$5",
        "3 km",
        "total",
      ),
    ).toEqual([
      "$10",
      "$20",
      "$30",
      "8%",
      "$60",
      "$20",
      "$66",
      undefined,
      "2 km",
      "500 m",
      "2.5 km",
      "5 km",
      undefined,
      "$5",
      "3 km",
      undefined,
    ]);
  });

  it("offers a total, and none after one or for mixed units", () => {
    expect(block("$10", "$20").total).toBe("$30");
    expect(block("$10", "$20", "total").total).toBeUndefined();
    expect(block("Rate = $95", "Hours = 6", "Rate * Hours").total).toBe(
      undefined,
    );
  });

  it("uses names of the note and of other blocks", () => {
    const [first, second] = calculateBlocks([
      "Day rate = $95",
      "```calc",
      "days = 2",
      "Day rate * days",
      "```",
      "```calc",
      "days + 1",
      "```",
    ]);
    expect(first.lines[1].answer).toBe("$190");
    expect(second.lines[0].answer).toBe("3");
    expect(second.names).toEqual([
      { name: "Day rate", value: "$95" },
      { name: "days", value: "2" },
    ]);
  });

  it("keeps the rate that a line stores", () => {
    const lines = ["```calc", "€100 in USD", "€100 in USD @ 1.05", "```"];
    const [{ lines: found }] = calculateBlocks(lines, () => 1.2);
    expect(found[0]).toMatchObject({
      answer: "120 USD",
      rate: { from: "EUR", to: "USD", value: 1.2, stored: false },
    });
    expect(found[1]).toMatchObject({
      answer: "105 USD",
      rate: { stored: true },
    });
    expect(calculateBlocks(lines)[0].lines[0].answer).toBeUndefined();
  });

  it("answers questions from their formula", () => {
    const lines = ["```calc", "Rent = $900", "? each = Rent / 3", "```"];
    expect(calculateBlocks(lines)[0].lines[1]).toMatchObject({
      kind: "question",
      question: "each",
      answer: "$300",
    });
    expect(
      calculateBlocks(["```calc", "? how much", "```"])[0].lines[0],
    ).toEqual(expect.not.objectContaining({ answer: expect.anything() }));
    expect(isFormula(lines, 2, "Rent / 2")).toBe(true);
    expect(isFormula(lines, 2, "Rent divided by 2")).toBe(false);
    expect(isFormula(lines, 2, "Rent / 2\n1")).toBe(false);
  });

  it("copies lines with their answers", () => {
    expect(
      withAnswers(
        block("# Trip", "Hotel: $140 * 3 // three", "Food = $80", ""),
      ),
    ).toBe(
      "# Trip\nHotel: $140 * 3 = $420 // three\nFood = $80\n\nTotal = $500",
    );
  });

  it("finds blocks next to other code", () => {
    expect(
      findCalcBlocks(["```", "a", "```", "```calc", "1", "```", "```calc"]),
    ).toEqual([
      { start: 4, end: 5 },
      { start: 7, end: 7 },
    ]);
  });
});
