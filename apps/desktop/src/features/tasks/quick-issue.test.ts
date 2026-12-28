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

describe("more values in a title", () => {
  const projects = [
    { id: "garden-plan", title: "Garden plan" },
    { id: "plan", title: "Plan" },
  ];
  const all = (title: string, kept?: string[]) => {
    const { found, ...issue } = parseQuickIssue(title, now, kept, projects);
    return { ...issue, kinds: found.map(({ kind }) => kind) };
  };

  it("reads a project, estimate and repeat with the rest", () =>
    expect(
      all("Order paper ::Garden plan due friday ~45m every 2 weeks !!"),
    ).toEqual({
      title: "Order paper",
      project: "garden-plan",
      due: "2027-01-01",
      estimate: 45,
      repeat: "every 2 weeks",
      priority: "medium",
      labels: [],
      kinds: ["project", "due", "estimate", "repeat", "priority"],
    }));

  it("knows a project that ends like a word for a planned day", () => {
    expect(all("Write intro ::Garden plan friday")).toMatchObject({
      title: "Write intro",
      project: "garden-plan",
      due: "2027-01-01",
      planned: undefined,
    });
    expect(all("Write intro ::Garden plan plan friday")).toMatchObject({
      title: "Write intro",
      project: "garden-plan",
      planned: "2027-01-01",
    });
  });

  it("keeps an unknown project in the title", () =>
    expect(all("Order paper ::Garden")).toMatchObject({
      title: "Order paper ::Garden",
      project: undefined,
    }));

  it("reads a planned day beside a due date", () =>
    expect(all("Write plan monday due Jan 5")).toMatchObject({
      title: "Write",
      planned: "2026-12-28",
      due: "2027-01-05",
    }));

  it("gives a repeat its first day", () => {
    expect(all("Water the plants every monday")).toMatchObject({
      title: "Water the plants",
      repeat: "every week on monday",
      due: "2026-12-28",
    });
    expect(all("Water the plants every 2 days")).toMatchObject({ due: null });
  });

  it("keeps words that the user wants", () =>
    expect(all("Check it every day", ["every day"])).toMatchObject({
      title: "Check it every day",
      repeat: undefined,
    }));

  it.each(["~0m", "~", "~9999m", "~about"])("leaves %s as text", (word) =>
    expect(all(`Call ${word}`).title).toBe(`Call ${word}`),
  );
});
