import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formatNoteQuery, parseNoteQuery } from "../../shared/note-query";
import { wordStem } from "../../shared/search-text";
import { tagPlaces } from "../../shared/tags";
import { indexVault } from "./index/indexer";
import { noteRecords } from "./note-records";
import type { NoteSearchOptions } from "./note-search";
import { searchPassages } from "./passage-search";
import { searchNotes } from "./search";
import { readSynonyms, writeSynonyms } from "./synonyms";

const DAY = 86_400_000;
const NOTES: Record<string, string> = {
  "Work/Kickoff.md":
    "---\nstatus: active\npriority: 3\ndue: 2026-11-02\ntags: [client]\n---\n# Kickoff\n\nRiver bridge plan.\n\n## Meeting notes\n\nThe budget for the river was approved.\n\n### Details\n\nPay in May.\n\n## Other\n\nBudget talk again. [[Bridge]]\n\n- [ ] Call Sam #work/clients\n",
  "Work/Bridge.md":
    "---\nstatus: draft\npriority: 12\n---\n# Bridge\n\nA bridge without water.\n\n- [x] Measure\n",
  "Home/Cafes.md":
    "# Coffee\n\nThe cafes near the studio. Running shoes.\n\n`#code` and [a](#here) and #home\n",
  "Home/River.md":
    "# River\n\nOnly the river. ![](a.png)\n\n[[Kickoff]] [[Nowhere]]\n",
  "Asia.md":
    "# 亚洲\n\n我们今天讨论项目计划和预算。\n\n来週の会議は東京駅です。\n\nวันนี้เราไปตลาดด้วยกัน\n\n오늘은초등학교에서만나요\n",
};
let dir = "";
let db = "";
beforeAll(() => {
  dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "copper-query-")),
  );
  Object.entries(NOTES).forEach(([name, text], age) => {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    const when = new Date(Date.now() - age * 10 * DAY);
    fs.utimesSync(file, when, when);
  });
  fs.writeFileSync(path.join(dir, "a.png"), "");
  db = path.join(dir, "index.db");
  indexVault(db, dir);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const names = (query: string, options?: NoteSearchOptions) =>
  searchNotes(db, query, options)
    .map((hit) => path.basename(hit.path, ".md"))
    .sort();

describe("query language", () => {
  it.each([
    ["river bridge", ["Kickoff"]],
    ["river OR bridge", ["Bridge", "Kickoff", "River"]],
    ['"river bridge"', ["Kickoff"]],
    ['"bridge river"', []],
    ["bridge -river", ["Bridge"]],
    ["tag:work", ["Kickoff"]],
    ["tag:WORK/clients", ["Kickoff"]],
    ["tag:client", ["Kickoff"]],
    ["tag:code", []],
    ["folder:work", ["Bridge", "Kickoff"]],
    ["folder:Wor", []],
    ["-folder:Work -folder:Home", ["Asia"]],
    ["name:cof", ["Cafes"]],
    ["heading:meeting", ["Kickoff"]],
    ["prop:status", ["Bridge", "Kickoff"]],
    ["prop:status=active", ["Kickoff"]],
    ["prop:priority>=10", ["Bridge"]],
    ["prop:status~act", ["Kickoff"]],
    ["prop:due<2026-12-01", ["Kickoff"]],
    ["-prop:status", ["Asia", "Cafes", "River"]],
    ["has:todo", ["Kickoff"]],
    ["has:done", ["Bridge"]],
    ["has:image", ["River"]],
    ["links-to:Bridge", ["Kickoff"]],
    ["links-to:nowhere", ["River"]],
    ["linked-from:Kickoff", ["Bridge"]],
    ["changed:5d", ["Kickoff"]],
    ["on:today", ["Kickoff"]],
    ["before:yesterday", ["Asia", "Bridge", "Cafes", "River"]],
  ])("%s", (query, expected) => {
    expect(names(query)).toEqual(expected);
  });

  it("knows the open note as this", () => {
    expect(names("links-to:this", { self: "Work/Bridge.md" })).toEqual([
      "Kickoff",
    ]);
    expect(names("links-to:this")).toEqual([]);
  });

  it("matches any word when asked, but still obeys filters", () => {
    expect(names("river studio")).toEqual([]);
    expect(names("river studio", { any: true })).toEqual([
      "Cafes",
      "Kickoff",
      "River",
    ]);
    expect(names("river studio folder:Home", { any: true })).toEqual([
      "Cafes",
      "River",
    ]);
  });

  it("sorts by a property and keeps notes without it last", () => {
    const sorted = (query: string) =>
      searchNotes(db, query).map((hit) => path.basename(hit.path, ".md"));
    expect(sorted("bridge OR river sort:priority")).toEqual([
      "Kickoff",
      "Bridge",
      "River",
    ]);
    expect(sorted("bridge OR river sort:-priority")).toEqual([
      "Bridge",
      "Kickoff",
      "River",
    ]);
    expect(
      noteRecords(db, "folder:Work sort:title").map(({ title }) => title),
    ).toEqual(["Bridge", "Kickoff"]);
  });

  it("writes a query back the way it was read", () => {
    for (const query of [
      'river "two words" -draft',
      'tag:work OR tag:home -folder:"Old stuff"',
      'prop:"due date"<=2026-01-01 prop:status has:todo changed:7d sort:-title',
    ])
      expect(formatNoteQuery(parseNoteQuery(query))).toBe(query);
  });

  it("treats a filter it can't read as text and names it", () => {
    const query = parseNoteQuery("has:pizza before:soon http://a.b 10:30");
    expect(query.unread).toEqual(["has:pizza", "before:soon"]);
    expect(query.groups.flat().every(({ kind }) => kind === "text")).toBe(true);
    expect(() => names('" -  prop: tag: OR OR')).not.toThrow();
  });
});

describe("languages", () => {
  it.each([
    "项目",
    "预算",
    "今天讨论",
    "東京",
    "会議",
    "駅",
    "ตลาด",
    "เราไป",
    "초등학교",
    "학교",
  ])("finds %s inside a sentence and marks it", async (word) => {
    expect(names(word)).toEqual(["Asia"]);
    const [hit] = await searchPassages(db, word);
    expect(hit.passages[0].match).toBe(word);
  });
  it("does not find letters that are not next to each other", () => {
    expect(names("项算")).toEqual([]);
  });

  it.each([
    ["cafe", "Cafes"],
    ["cafés", "Cafes"],
    ["studios", "Cafes"],
    ["run", "Cafes"],
    ["runs", "Cafes"],
    ["approve", "Kickoff"],
    ["meetings", "Kickoff"],
  ])("finds other forms of %s", (word, note) => {
    expect(names(word)).toEqual([note]);
  });
  it("keeps a phrase and an exact search as written", async () => {
    expect(names('"studios"')).toEqual([]);
    expect(await searchPassages(db, "studios", { wholeWord: true })).toEqual(
      [],
    );
  });
  it.each([
    ["class", "class"],
    ["news", "new"],
    ["bring", "bring"],
    ["making", "mak"],
    ["make", "mak"],
    ["stories", "story"],
    ["running", "run"],
    ["bus", "bus"],
    ["analysis", "analysis"],
  ])("stems %s to %s", (word, stem) => {
    expect(wordStem(word)).toBe(stem);
  });

  it("finds words that the Vault calls the same", () => {
    writeSynonyms(dir, [["water crossing", "bridge"], ["alone"], "bad"]);
    const synonyms = readSynonyms(dir);
    expect(synonyms).toEqual([["water crossing", "bridge"]]);
    expect(names('"water crossing"', { synonyms })).toEqual([
      "Bridge",
      "Kickoff",
    ]);
    expect(names('"water crossing"')).toEqual([]);
  });
});

it("shows only passages under a heading that is asked for", async () => {
  const [hit] = await searchPassages(db, "heading:meeting budget");
  expect(hit.passages.map(({ text }) => text)).toEqual([
    "The budget for the river was approved.",
  ]);
  expect(await searchPassages(db, "heading:other river")).toEqual([]);
  expect(await searchPassages(db, "heading:meeting pay")).toHaveLength(1);
});

it.each([
  ["heading:other river", 0],
  ["heading:meeting budget", 1],
  ["heading:meeting budget nowhere", 0],
  ["heading:meeting budget OR nowhere", 1],
])(
  "finds the same notes in lists as in the search for %s",
  async (query, count) => {
    expect(await searchPassages(db, query)).toHaveLength(count);
    expect(searchNotes(db, query)).toHaveLength(count);
    expect(noteRecords(db, query)).toHaveLength(count);
  },
);

it("finds tags in text but not in code, links and numbers", () => {
  const text =
    "#a and (#b/c) x#no `#code` [l](#here) [[#Part]] #12 #2026-plan\n\n```\n#fenced\n```\n# Title #d/\n";
  expect(
    tagPlaces(text).map(({ tag, from, to }) => [tag, text.slice(from, to)]),
  ).toEqual([
    ["a", "a"],
    ["b/c", "b/c"],
    ["2026-plan", "2026-plan"],
    ["d", "d"],
  ]);
});
