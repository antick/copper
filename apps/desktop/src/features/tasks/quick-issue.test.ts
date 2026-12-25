import { describe, expect, it } from "vitest";
import { parseQuickIssue } from "../../../shared/quick-issue";

// A Friday.
const now = new Date(2026, 11, 25, 9);
const read = (title: string, kept?: string[]) => {
  const { found: _found, ...issue } = parseQuickIssue(title, now, kept);
  return issue;
};
const plain = { due: null, priority: null, labels: [] };

describe("typed shortcuts", () => {
  it("reads everything at the end in any order", () => {
    expect(read("Call Sam tomorrow !! #work #home/yard")).toEqual({
      title: "Call Sam",
      due: "2026-12-26",
      priority: "medium",
      labels: ["work", "home/yard"],
    });
    expect(read("Call Sam #work ! today")).toEqual({
      title: "Call Sam",
      due: "2026-12-25",
      priority: "low",
      labels: ["work"],
    });
  });

  it.each([
    ["friday", "2027-01-01"],
    ["Monday", "2026-12-28"],
    ["next mon", "2026-12-28"],
    ["next fri", "2027-01-01"],
    ["next week", "2026-12-28"],
    ["next month", "2027-01-01"],
    ["Dec 31", "2026-12-31"],
    ["Jan 5th", "2027-01-05"],
    ["5 january", "2027-01-05"],
    ["2027-02-28", "2027-02-28"],
    ["by Monday", "2026-12-28"],
  ])("reads %s as %s", (words, due) => {
    expect(read(`Pay rent ${words}`)).toEqual({
      ...plain,
      title: "Pay rent",
      due,
    });
  });

  it("goes past the coming Friday for next Friday", () => {
    const monday = new Date(2026, 11, 21);
    expect(parseQuickIssue("Pay next fri", monday).due).toBe("2027-01-01");
    expect(parseQuickIssue("Pay friday", monday).due).toBe("2026-12-25");
  });

  it.each([
    "Fix the today view",
    "Look at the sun",
    "Close #42",
    "Release Feb 30",
    "Today",
    "Say hello !!!!!",
    "May 5",
    "Ship  it",
  ])("leaves %s as it is", (title) => {
    expect(read(title)).toEqual({ ...plain, title });
  });

  it("keeps words the user wants in the title", () => {
    expect(read("Plan for tomorrow", ["tomorrow"])).toEqual({
      ...plain,
      title: "Plan for tomorrow",
    });
  });
});
