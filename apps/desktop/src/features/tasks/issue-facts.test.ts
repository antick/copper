import { describe, expect, it } from "vitest";
import { issueFacts, nestIssues } from "@/features/tasks/issue-facts";
import { matchesRules, ruleChips } from "@/features/tasks/issue-rules";
import { nextReview, projectsToReview } from "@/features/tasks/project-review";
import {
  type IssueRules,
  normalizeIssueViews,
} from "@/lib/copper/task-settings";
import type { TaskIssue, TaskProject } from "@/lib/copper/tasks";

const issue = (id: string, fields: Partial<TaskIssue> = {}): TaskIssue => ({
  path: `${id}.md`,
  id,
  title: id,
  status: "todo",
  priority: "none",
  project: null,
  labels: [],
  due: null,
  rank: id,
  created: "",
  updated: "",
  ...fields,
});
const project = (id: string, fields: Partial<TaskProject> = {}) =>
  ({
    id,
    title: id,
    status: "started",
    archived: false,
    ...fields,
  }) as TaskProject;
const names = (list: { issue: TaskIssue; depth: number }[]) =>
  list.map(({ issue: { id }, depth }) => `${"-".repeat(depth)}${id}`);

describe("facts", () => {
  it("knows what blocks, what is ready and what is done", () => {
    const facts = issueFacts(
      [
        issue("A"),
        issue("B", { blockedBy: ["A", "GONE"], parent: "A" }),
        issue("C", { status: "done", parent: "A" }),
        issue("D", { blockedBy: ["C"] }),
        issue("E", { blockedBy: ["GONE"] }),
        issue("F", { claimedBy: "Robot" }),
        issue("G", { status: "backlog" }),
        issue("H", { status: "in_review" }),
      ],
      [],
    );
    const ready = [...facts].flatMap(([id, fact]) => (fact.ready ? id : []));
    expect(ready).toEqual(["A", "D", "E"]);
    expect(facts.get("A")).toMatchObject({ doneChildren: 1, blocked: false });
    expect(facts.get("A")?.blocks.map(({ id }) => id)).toEqual(["B"]);
    expect(facts.get("B")).toMatchObject({
      blocked: true,
      blockers: [
        { id: "A", open: true },
        { id: "GONE", open: false, issue: undefined },
      ],
    });
  });

  it("nests sub-issues, folds them and survives a loop", () => {
    const list = [
      issue("B", { parent: "A" }),
      issue("A"),
      issue("C", { parent: "B" }),
      issue("X", { parent: "Y" }),
      issue("Y", { parent: "X" }),
      issue("Z", { parent: "HIDDEN" }),
    ];
    expect(names(nestIssues(list))).toEqual(["A", "-B", "--C", "Z", "X", "-Y"]);
    expect(names(nestIssues(list, new Set(["A"])))).toEqual([
      "A",
      "Z",
      "X",
      "-Y",
    ]);
  });
});

describe("rules", () => {
  const today = "2026-12-28";
  const list = [
    issue("A", { priority: "high", labels: ["ui"], due: "2026-12-27" }),
    issue("B", { project: "site", due: "2027-01-05", planned: "2026-12-20" }),
    issue("C", { blockedBy: ["A"], planned: "2027-02-01" }),
    issue("D", {
      status: "done",
      project: "old",
      due: "2026-12-01",
      planned: "2026-12-01",
    }),
  ];
  const facts = issueFacts(list, []);
  const found = (rules: IssueRules) =>
    list
      .filter((item) => matchesRules(item, rules, facts, today))
      .map(({ id }) => id)
      .join("");

  it.each([
    [{}, "ABCD"],
    [{ ready: true }, "AB"],
    [{ priorities: ["high", "urgent"] }, "A"],
    [{ labels: ["ui", "gone"] }, "A"],
    [{ labels: ["gone"] }, ""],
    [{ projects: [""] }, "AC"],
    [{ due: "overdue" }, "A"],
    [{ due: "fortnight" }, "ABD"],
    [{ due: "none" }, "C"],
    [{ planned: "today" }, "B"],
    [{ planned: "none", ready: true }, "A"],
  ] as [IssueRules, string][])("%j finds %s", (rules, ids) =>
    expect(found(rules)).toBe(ids),
  );

  it("takes one filter out and keeps the others", () => {
    const chips = ruleChips(
      { ready: true, due: "week", projects: ["", "site"] },
      [project("site", { title: "Website" })],
    );
    expect(chips.map(({ name, value }) => `${name} ${value}`)).toEqual([
      "Project No project, Website",
      "Due In 7 days",
    ]);
    expect(chips[1].rest).toEqual({ ready: true, projects: ["", "site"] });
  });
});

it("repairs saved views from a file", () => {
  expect(
    normalizeIssueViews([
      { id: "1", name: " Design ", rules: { labels: ["ui", 4], due: "x" } },
      { id: "1", name: "Twice" },
      { id: "2", name: "" },
      null,
      { id: "3", name: "Odd", status: "?", groupBy: "?", sort: "due" },
    ]),
  ).toEqual([
    {
      id: "1",
      name: "Design",
      status: "all",
      rules: { labels: ["ui"] },
      groupBy: "none",
      sort: "rank",
    },
    {
      id: "3",
      name: "Odd",
      status: "all",
      rules: {},
      groupBy: "none",
      sort: "due",
    },
  ]);
  expect(normalizeIssueViews("no")).toEqual([]);
});

it("finds projects to review", () => {
  const today = "2026-12-28";
  const never = project("Never", { review: "every 2 weeks" });
  const late = project("Late", {
    review: "every week",
    reviewed: "2026-12-01",
  });
  const later = project("Later", {
    review: "every month",
    reviewed: "2026-12-20",
  });
  expect(nextReview(later, today)).toBe("2027-01-20");
  expect(nextReview(project("None"), today)).toBeNull();
  expect(
    projectsToReview(
      [
        never,
        later,
        late,
        project("None"),
        { ...late, id: "Done", status: "completed" },
      ],
      today,
    ).map(({ id }) => id),
  ).toEqual(["Late", "Never"]);
});
