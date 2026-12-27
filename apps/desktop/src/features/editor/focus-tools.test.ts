import { EditorState } from "@codemirror/state";
import type { DecorationSet } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";
import { dimmed } from "@/features/editor/extensions/quiet-writing";
import { veiled } from "@/features/editor/private-mode";
import { countWritten, streak } from "@/features/editor/word-goal";
import { formatTemplateDate } from "@/features/templates/template";
import {
  dailyNotePath,
  dayOfNote,
  neighborDay,
} from "../../../shared/daily-note";

function parts(state: EditorState, set: DecorationSet) {
  const found: [string, string][] = [];
  set.between(0, state.doc.length, (from, to, value) => {
    found.push([state.sliceDoc(from, to), value.spec.class as string]);
  });
  return found;
}
const at = (marked: string) =>
  EditorState.create({
    doc: marked.replace("|", ""),
    selection: { anchor: marked.indexOf("|") },
  });

it("blurs all but the sentence that is being written", () => {
  const state = at("One. Tw|o here. Three.\n\nFour.");
  expect(parts(state, veiled(state)).map(([text]) => text)).toEqual([
    "One. ",
    " Three.",
    "Four.",
  ]);
});

it.each([
  ["# Plan\n- pay |Bob\n- call Ann", ["# Plan", "- ", "- call Ann"]],
  ["# Pl|an\nOne. Two.", ["# ", "One. Two."]],
  ["|- [ ] pay Bob\n- call Ann", ["- [ ] ", "- call Ann"]],
  ["| a | b |\n| - | - |\n| x | y |".replace("x", "x|"), null],
  ["> [!note] Title\n> bo|dy. More.", ["> [!note] Title", "> ", " More."]],
  // It is still the sentence of the cursor.
  ["One. |", [" "]],
])("blurs the other items, headings and cells of %j", (marked, blurred) => {
  // The cursor sign is the last bar of a table, so its place is given.
  const table = blurred === null;
  const state = table
    ? EditorState.create({
        doc: "| a | b |\n| - | - |\n| x | y |",
        selection: { anchor: 23 },
      })
    : at(marked);
  expect(parts(state, veiled(state)).map(([text]) => text)).toEqual(
    table ? ["| a | b |", "| - | - |", "| ", " | y |"] : blurred,
  );
});

it("fades text more the further away it is", () => {
  const state = at(
    `|now\n\n${Array.from({ length: 20 }, (_, n) => `l${n}`).join("\n\n")}`,
  );
  const classes = parts(state, dimmed(state, "paragraph")).map(
    ([, name]) => name,
  );
  expect(classes[0]).toBe("cm-copper-dim cm-copper-dim-0");
  expect(classes.at(-1)).toBe("cm-copper-dim cm-copper-dim-4");
  expect([...classes].sort()).toEqual(classes);
});

describe("daily notes", () => {
  const today = new Date(2026, 11, 26);
  const pathOf = (day: Date) =>
    dailyNotePath("Daily", "YYYY/MM/YYYY-MM-DD", day, formatTemplateDate);
  it("names the note of a day and reads the day back", () => {
    expect(pathOf(today)).toBe("Daily/2026/12/2026-12-26.md");
    expect(dailyNotePath("", "../D: MMM", today, formatTemplateDate)).toBe(
      "26- Dec.md",
    );
    expect(dayOfNote("Daily/2025/02/2025-02-28.md", pathOf, today)).toEqual(
      new Date(2025, 1, 28),
    );
    expect(dayOfNote("Daily/x.md", pathOf, today, 40)).toBeUndefined();
  });
  it("goes to the nearest day with a note, and stops at today", () => {
    const notes = new Set(["Daily/2026/11/2026-11-02.md"]);
    const exists = (day: Date) => notes.has(pathOf(day));
    const before = neighborDay(today, -1, exists, today);
    expect(before).toEqual(new Date(2026, 10, 2));
    expect(neighborDay(before ?? today, 1, exists, today)).toEqual(today);
    expect(neighborDay(today, 1, exists, today)).toBeUndefined();
  });
});

describe("word goal", () => {
  afterEach(() => localStorage.clear());
  const days = () =>
    JSON.parse(localStorage.getItem("copper:written:v") ?? "{}").days;
  it("counts words that were added, not the ones that were there", () => {
    countWritten("v", "a.md", 100, "2026-12-26");
    countWritten("v", "a.md", 130, "2026-12-26");
    countWritten("v", "b.md", 50, "2026-12-26");
    countWritten("v", "b.md", 20, "2026-12-26");
    expect(days()).toEqual({ "2026-12-26": 30 });
    countWritten("v", "a.md", 130, "2026-12-27");
    countWritten("v", "a.md", 135, "2026-12-27");
    expect(days()).toEqual({ "2026-12-26": 30, "2026-12-27": 5 });
  });
  it("counts days in a row, and today only once it is reached", () => {
    const now = new Date(2026, 11, 26);
    const done = { "2026-12-25": 10, "2026-12-24": 12, "2026-12-22": 90 };
    expect(streak(done, 10, now)).toBe(2);
    expect(streak({ ...done, "2026-12-26": 10 }, 10, now)).toBe(3);
    expect(streak(done, 11, now)).toBe(0);
  });
});
