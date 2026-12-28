import { describe, expect, it } from "vitest";
import { parseCsv, writeCsv } from "../../../shared/csv";
import {
  MAX_PARTS,
  repeatedRows,
  splitColumn,
  trimCells,
  withoutRows,
} from "../../../shared/csv-clean";
import { summarizeColumn } from "../../../shared/csv-summary";

const column = (...values: string[]) =>
  summarizeColumn(
    parseCsv(["Name", ...values.map((v) => `"${v}"`)].join("\n"), ","),
    0,
  );

describe("column summary", () => {
  it("describes numbers and says how many cells are not", () => {
    expect(column("3.50", "0.90", "", "12", "3.50", "soon")).toMatchObject({
      kind: "number",
      rows: 6,
      empty: 1,
      different: 4,
      others: 1,
      smallest: "0.90",
      largest: "12",
      total: 19.9,
      average: 4.975,
      decimals: 1,
    });
  });

  it("reads decimal commas and thousands signs when the column agrees", () => {
    expect(column("1.234,5", "2,5", "1.000")).toMatchObject({
      kind: "number",
      total: 2237,
      largest: "1.234,5",
    });
    expect(column("1,234.5", "2.5", "1,000")).toMatchObject({ total: 2237 });
    expect(column("1 234", "2 000 000", "5")).toMatchObject({
      total: 2_001_239,
    });
    expect(column("1'000", "−5")).toMatchObject({ total: 995 });
    // Nothing says that this is 1.234, so it is read as the most common way.
    expect(column("1,234", "5")).toMatchObject({ total: 1239 });
  });

  it("does not guess when a column mixes two ways", () => {
    expect(column("1.234,5", "1,234.5", "7", "8", "9")).toMatchObject({
      kind: "number",
      others: 2,
      total: 24,
    });
    expect(column("1.234,5", "1,234.5", "7").kind).toBe("text");
  });

  it("keeps codes, ids and wrong groups out of the numbers", () => {
    for (const text of ["00123", "1,23,4", "12345678901234567", "1.2.3", "-"])
      expect(column(text).kind, text).toBe("text");
    expect(column("12 %", "8%")).toMatchObject({
      kind: "number",
      percent: true,
      average: 10,
    });
    expect(column("12 %", "8", "9")).toMatchObject({
      kind: "number",
      others: 1,
    });
  });

  it("knows dates, and yes or no", () => {
    expect(
      column("2026-04-12", "2026-03-20T10:00:00+02:00", "later"),
    ).toMatchObject({
      kind: "date",
      smallest: "2026-03-20T10:00:00+02:00",
      others: 1,
    });
    expect(column("3/4/2026", "25/12/2025")).toMatchObject({
      kind: "date",
      smallest: "25/12/2025",
    });
    // 3 April or March 4: nothing says which.
    expect(column("3/4/2026", "5/6/2026").kind).toBe("text");
    expect(column("2026-02-30").kind).toBe("text");
    expect(column("Yes", "no", "yes")).toMatchObject({
      kind: "yes-no",
      common: [
        { value: "no", count: 1 },
        { value: "Yes", count: 1 },
        { value: "yes", count: 1 },
      ],
    });
  });

  it("describes text by its order and most common values", () => {
    expect(column("pear", "Apple", "pear", "fig 10", "fig 9")).toMatchObject({
      kind: "text",
      smallest: "Apple",
      largest: "pear",
      common: expect.arrayContaining([{ value: "pear", count: 2 }]),
    });
    expect(column("a", "b").common).toBeUndefined();
  });

  it("counts the spread, with one part for each of a few whole numbers", () => {
    expect(column("1", "3", "3").spread).toEqual([
      { from: 1, to: 1, count: 1 },
      { from: 2, to: 2, count: 0 },
      { from: 3, to: 3, count: 2 },
    ]);
    const spread = column("0", "50", "100").spread ?? [];
    expect(spread).toHaveLength(10);
    expect(spread.map(({ count }) => count)).toEqual([
      1, 0, 0, 0, 0, 1, 0, 0, 0, 1,
    ]);
    expect(column("4", "4").spread).toEqual([{ from: 4, to: 4, count: 2 }]);
  });

  it("works on empty and missing cells", () => {
    expect(column("", " ")).toMatchObject({ kind: "empty", rows: 2, empty: 2 });
    expect(summarizeColumn(parseCsv("", ","), 0)).toMatchObject({ rows: 0 });
    expect(summarizeColumn(parseCsv("a,b\n1\n1,2", ","), 1)).toMatchObject({
      empty: 1,
      kind: "number",
    });
  });
});

describe("repeated rows", () => {
  const text = 'n,m\na,1\n"a",1\na,2\nb,\nb\nab,c\na,bc\n';
  const table = parseCsv(text, ",");

  it("marks the later ones and leaves the rest as written", () => {
    const rows = repeatedRows(table);
    expect([...rows]).toEqual([2, 5]);
    expect(writeCsv(withoutRows(table, rows))).toBe(
      "n,m\na,1\na,2\nb,\nab,c\na,bc\n",
    );
  });

  it("can compare only some columns, and never takes the names", () => {
    expect([...repeatedRows(table, [0])]).toEqual([2, 3, 5, 7]);
    expect([...repeatedRows(parseCsv("a\na\na", ","))]).toEqual([2]);
  });
});

describe("spaces", () => {
  it("changes only cells that have some around their text", () => {
    const text = '"a" ,b , "c"\n"q ""x""",  ,"keep"\n1, 2,3';
    const { table, changed } = trimCells(parseCsv(text, ","));
    expect([...changed]).toEqual(["0:0", "0:1", "0:2", "1:1", "2:1"]);
    expect(writeCsv(table)).toBe('a,b,"""c"""\n"q ""x""",,"keep"\n1,2,3');
  });

  it("gives the same text back when there is nothing to do", () => {
    const text = 'a;"b;c"\n;\n';
    const result = trimCells(parseCsv(text, ";"));
    expect(result.changed.size).toBe(0);
    expect(writeCsv(result.table)).toBe(text);
  });
});

describe("splitting a column", () => {
  const split = (text: string, at: number, sign: string) => {
    const { table, added } = splitColumn(parseCsv(text, ","), at, sign);
    return { text: writeCsv(table), added };
  };

  it("puts the parts beside it, with empty cells where parts are missing", () => {
    expect(
      split('Who,"Age"\n"Ada, London, UK",36\nBob,"41"\n', 0, ","),
    ).toEqual({
      text: 'Who,Who 1,Who 2,Who 3,"Age"\n"Ada, London, UK",Ada,London,UK,36\nBob,Bob,,,"41"\n',
      added: 3,
    });
  });

  it("uses the names in the first row when they split alike", () => {
    expect(split("First/Last\nAda/Byron", 0, "/").text).toBe(
      "First/Last,First,Last\nAda/Byron,Ada,Byron",
    );
  });

  it("changes nothing without the sign, and fills rows that are too short", () => {
    expect(split("a,b\n1,2", 0, ";")).toEqual({ text: "a,b\n1,2", added: 0 });
    expect(split("a,b\n1,2", 0, "")).toEqual({ text: "a,b\n1,2", added: 0 });
    expect(split("a,b\n1\n2,x-y", 1, "-").text).toBe(
      "a,b,b 1,b 2\n1,,,\n2,x-y,x,y",
    );
  });

  it("keeps the rest in the last part when there are very many", () => {
    const { added, text } = split(`a\n${"x-".repeat(40)}x`, 0, "-");
    expect(added).toBe(MAX_PARTS);
    expect(text.endsWith(`,${"x-".repeat(21)}x`)).toBe(true);
  });
});

it("stays quick with 50,000 rows", () => {
  const rows = Array.from(
    { length: 50_000 },
    (_, row) =>
      `Plant ${row % 40_000},"${row % 97}, bed ${row % 7}",${(row * 7) % 1000}.${row % 10}, ${row}`,
  );
  const table = parseCsv(`name,bed,price,id\n${rows.join("\n")}\n`, ",");
  const times: Record<string, number> = {};
  const timed = (name: string, run: () => unknown) => {
    const start = performance.now();
    run();
    times[name] = Math.round(performance.now() - start);
  };
  timed("summary of numbers", () => summarizeColumn(table, 2));
  timed("summary of text", () => summarizeColumn(table, 0));
  timed("repeated rows", () => repeatedRows(table));
  timed("trim", () => trimCells(table));
  timed("split", () => splitColumn(table, 1, ","));
  // Far above what they take, so that only a slow way of working fails.
  for (const [name, time] of Object.entries(times))
    expect(time, name).toBeLessThan(2_000);
});
