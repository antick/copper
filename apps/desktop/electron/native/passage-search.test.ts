import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { indexVault } from "./index/indexer";
import { searchPassages } from "./passage-search";
import { scanTexts } from "./scan-texts";

let dir: string;
let db: string;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-passages-"));
  db = path.join(dir, "index.db");
  const files: Record<string, string> = {
    "Trip.md":
      "---\nstatus: open\n---\n\n# Trip\n\nThe Harbor hotel.\n\n## Food\r\n\r\nharbor café one\r\nparty Harbor\n",
    "Log.md": "entry\n".repeat(1_005),
    "Art.md": "# Art\n\nArt and party.\n",
    "Party.md": "Only a party.",
    "Archive/Old.md": "harbor",
    "Plan.canvas": JSON.stringify({
      nodes: [
        { id: "a", type: "text", text: "Call the\nhotel" },
        ...Array.from({ length: 25 }, (_, index) => ({
          id: `c${index}`,
          type: "text",
          text: `Step ${index}`,
        })),
        { id: "g", type: "group", label: "Harbor day" },
      ],
      edges: [{ id: "e", label: "then harbor" }],
    }),
  };
  for (const [name, contents] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, "v", name)), { recursive: true });
    fs.writeFileSync(path.join(dir, "v", name), contents);
  }
  indexVault(db, path.join(dir, "v"));
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const paths = async (
  ...args: Parameters<typeof searchPassages> extends [string, ...infer Rest]
    ? Rest
    : never
) => (await searchPassages(db, ...args)).map(({ path }) => path);

describe("passages", () => {
  it("lists each line of a note with its heading and place", async () => {
    const [trip, plan] = await searchPassages(db, "harbor");
    expect(trip).toMatchObject({ path: "Trip.md", kind: "note", total: 3 });
    expect(
      trip.passages.map(({ line, heading, column, match }) => [
        line,
        heading,
        column,
        match,
      ]),
    ).toEqual([
      [7, undefined, 4, "Harbor"],
      [11, "Food", 0, "harbor"],
      [12, "Food", 6, "Harbor"],
    ]);
    expect(trip.passages[1].text).toBe("harbor café one");
    expect(plan).toMatchObject({
      path: "Plan.canvas",
      kind: "board",
      passages: [
        { item: "g", heading: "Group" },
        { item: "e", heading: "Arrow" },
      ],
    });
  });
  it("finds words on boards when one card has them all", async () => {
    expect(await paths("call hotel")).toEqual(["Plan.canvas"]);
    expect(await paths("call hotel", { any: true })).toEqual([
      "Trip.md",
      "Plan.canvas",
    ]);
    expect(await paths("call day")).not.toContain("Plan.canvas");
  });
  it.each([{}, { matchCase: true }])(
    "sends some passages of each note and all of one with %o",
    async (options) => {
      const counts = async (query: string, path?: string) =>
        (await searchPassages(db, query, { ...options, path })).map((hit) => [
          hit.path,
          hit.passages.length,
          hit.total,
        ]);
      expect(await counts("entry")).toEqual([["Log.md", 20, 1005]]);
      expect(await counts("entry", "Log.md")).toEqual([["Log.md", 1000, 1005]]);
      expect(await counts("Step")).toEqual([["Plan.canvas", 20, 25]]);
      expect(await counts("Step", "Plan.canvas")).toEqual([
        ["Plan.canvas", 25, 25],
      ]);
      expect(await counts("Step", "Log.md")).toEqual([]);
    },
  );
  it("matches case and whole words", async () => {
    expect(await paths("art", { wholeWord: true })).toEqual(["Art.md"]);
    const [trip] = await searchPassages(db, "Harbor", { matchCase: true });
    expect(trip.total).toBe(2);
    expect(await paths("cafe", { wholeWord: true })).toEqual([]);
    expect(await paths("café", { wholeWord: true })).toEqual(["Trip.md"]);
  });
  it("reads expressions and explains wrong ones", async () => {
    const [trip] = await searchPassages(db, "h\\w+r (café|hotel)", {
      pattern: true,
    });
    expect(trip.passages.map(({ match }) => match)).toEqual([
      "Harbor hotel",
      "harbor café",
    ]);
    expect(await paths("z*", { pattern: true })).toEqual([]);
    // Other tools allow a backslash before any sign.
    expect(await paths("harbor\\ caf\\w*|x\\-\\_y", { pattern: true })).toEqual(
      ["Trip.md"],
    );
    expect(
      await paths("[\\-h]arbor\\ café", { pattern: true, matchCase: true }),
    ).toEqual(["Trip.md"]);
    await expect(searchPassages(db, "har(", { pattern: true })).rejects.toThrow(
      "not valid: Unterminated group",
    );
  });
  it("stops an expression that never ends", async () => {
    const started = Date.now();
    await expect(
      scanTexts(/(a+)+$/u, [`${"a".repeat(60)}b`], 1, 150),
    ).rejects.toThrow("takes too long");
    expect(Date.now() - started).toBeLessThan(1500);
  });
});
