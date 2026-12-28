import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  activeReview,
  addToReview,
  answerReview,
  dueNotes,
  intervalLabel,
  LONGEST,
  moveInReview,
  NO_REVIEW,
  nextDays,
  parseReview,
  removeFromReview,
  reviewOf,
  undoAnswer,
} from "../../shared/note-review";
import { VAULT_FILE_CHANGED, vaultFileText } from "../../shared/vault-file";
import { followReview, habitsFile, reviewFile } from "./review";

describe("schedule", () => {
  it("grows for each better answer and starts again after Forgot", () => {
    for (const days of [0, 1, 2, 5, 40]) {
      const [forgot, hard, good, easy] = (
        ["forgot", "hard", "good", "easy"] as const
      ).map((answer) => nextDays(days, answer));
      expect(forgot).toBe(1);
      expect(hard).toBeGreaterThan(Math.max(1, days));
      expect(good).toBeGreaterThan(hard ?? 0);
      expect(easy).toBeGreaterThan(good ?? 0);
    }
    expect([1, 3, 8, 20].map((days) => nextDays(days, "good"))).toEqual([
      3, 8, 20, 50,
    ]);
    expect(nextDays(300, "easy")).toBe(LONGEST);
    expect(nextDays(LONGEST, "good")).toBe(LONGEST);
  });

  it("names an interval", () => {
    expect([1, 4, 30, 61, 365].map(intervalLabel)).toEqual([
      "1 day",
      "4 days",
      "1 month",
      "2 months",
      "1 year",
    ]);
  });

  it("counts calendar days over a month end, a leap day and a clock change", () => {
    const due = (today: string) =>
      reviewOf(
        answerReview(
          {
            version: 1,
            notes: [{ path: "a.md", due: today, days: 1 }],
          },
          "a.md",
          "good",
          today,
        ),
        "a.md",
      )?.due;
    expect(due("2027-01-30")).toBe("2027-02-02");
    expect(due("2028-02-27")).toBe("2028-03-01");
    // Clocks change on these days in Europe and in the United States.
    expect(due("2027-03-27")).toBe("2027-03-30");
    expect(due("2027-11-06")).toBe("2027-11-09");
  });

  it("brings a new note back tomorrow, and keeps a schedule that is there", () => {
    const data = addToReview(NO_REVIEW, "a.md", "2026-12-31");
    expect(data.notes).toEqual([{ path: "a.md", due: "2027-01-01", days: 0 }]);
    expect(addToReview(data, "a.md", "2027-05-01")).toBe(data);
    expect(dueNotes(data, "2026-12-31")).toEqual([]);
    expect(dueNotes(data, "2027-01-04")).toHaveLength(1);
  });

  it("takes back an answer, but not over a later one", () => {
    const first = addToReview(NO_REVIEW, "a.md", "2026-12-30");
    const before = first.notes[0];
    const second = answerReview(first, "a.md", "easy", "2026-12-31");
    const after = second.notes[0];
    if (!before || !after) throw new Error("no note");
    expect(undoAnswer(second, before, after).notes).toEqual([before]);
    const third = answerReview(second, "a.md", "hard", "2027-01-04");
    expect(undoAnswer(third, before, after)).toBe(third);
    const gone = removeFromReview(second, "a.md");
    expect(undoAnswer(gone, before, after)).toBe(gone);
  });

  it("moves with a folder, and leaves names that only look alike", () => {
    const notes = ["Ideas/a.md", "Ideas/b.md", "Ideas 2/a.md"].map((path) => ({
      path,
      due: "2026-12-28",
      days: 3,
    }));
    const moved = moveInReview({ version: 1, notes }, "Ideas", "Old");
    expect(moved.notes.map(({ path }) => path)).toEqual([
      "Ideas 2/a.md",
      "Old/a.md",
      "Old/b.md",
    ]);
  });

  it("does not bring back notes in Archive", () => {
    const data = {
      version: 1 as const,
      notes: [{ path: "Archive/a.md", due: "2026-12-01", days: 3 }],
    };
    expect(activeReview(data)).toEqual([]);
    expect(dueNotes(data, "2026-12-28")).toEqual([]);
  });

  it("refuses data that it does not understand", () => {
    const note = { path: "a.md", due: "2026-12-28", days: 1 };
    for (const data of [
      null,
      {},
      { version: 2, notes: [] },
      { version: 1, notes: [{ ...note, due: "2026-02-30" }] },
      { version: 1, notes: [{ ...note, days: -1 }] },
      { version: 1, notes: [note, note] },
    ])
      expect(() => parseReview(JSON.stringify(data))).toThrow();
    expect(
      parseReview(JSON.stringify({ version: 1, notes: [note] })).notes,
    ).toEqual([note]);
  });
});

describe("files", () => {
  let root = "";
  const place = () => path.join(root, ".copper/review.json");
  const save = (...paths: string[]) =>
    reviewFile.write(
      root,
      vaultFileText({
        version: 1,
        notes: paths.map((item) => ({
          path: item,
          due: "2026-12-28",
          days: 4,
        })),
      }),
      reviewFile.read(root).revision,
    );
  const paths = () =>
    reviewFile.read(root).data?.notes.map((note) => note.path);
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "review-"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("never overwrites a newer file", () => {
    for (const [file, empty] of [
      [reviewFile, { version: 1, notes: [] }],
      [habitsFile, { version: 1, habits: [] }],
    ] as const) {
      const { data, revision } = file.read(root);
      expect(data).toBeNull();
      const next = file.write(root, vaultFileText(empty), revision);
      expect(() => file.write(root, vaultFileText(empty), revision)).toThrow(
        expect.objectContaining({ code: VAULT_FILE_CHANGED }),
      );
      expect(file.read(root)).toEqual({ data: empty, revision: next });
    }
  });

  it("follows a rename, a move, Archive, Trash and undo", () => {
    save("Ideas/a.md", "b.md");
    followReview(root, "Ideas/a.md", "Ideas/new.md");
    expect(paths()).toEqual(["Ideas/new.md", "b.md"]);
    followReview(root, "Ideas/new.md", "Ideas/a.md");
    followReview(root, "Ideas", "Old");
    followReview(root, "Old/a.md", "Archive/Old/a.md");
    expect(paths()).toEqual(["Archive/Old/a.md", "b.md"]);
    followReview(root, "Archive/Old/a.md", "Old/a.md");
    followReview(root, "Old");
    expect(paths()).toEqual(["b.md"]);
    expect(reviewFile.read(root).data?.notes[0]?.days).toBe(4);
  });

  it("makes no file for a Vault without a review", () => {
    followReview(root, "a.md", "b.md");
    expect(fs.existsSync(place())).toBe(false);
  });

  it("leaves a damaged file as it is", () => {
    save("a.md");
    fs.writeFileSync(place(), "{ broken");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => followReview(root, "a.md", "b.md")).not.toThrow();
    expect(() => reviewFile.read(root)).toThrow(/review\.json/);
    expect(() => reviewFile.write(root, vaultFileText(NO_REVIEW), "")).toThrow(
      /damaged/,
    );
    expect(fs.readFileSync(place(), "utf8")).toBe("{ broken");
  });
});
