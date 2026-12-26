import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { backlinksFor } from "./backlinks";
import { indexVault, removeIndexedPath } from "./index/indexer";

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("backlinks", () => {
  it("lists linking notes but not Journal entries", () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "copper-backlinks-"));
    temps.push(parent);
    const root = path.join(parent, "Vault");
    const db = path.join(parent, "index.db");
    const write = (relative: string, text: string) => {
      fs.mkdirSync(path.join(root, path.dirname(relative)), {
        recursive: true,
      });
      fs.writeFileSync(path.join(root, relative), text);
    };
    write("Plan.md", "# Plan\n");
    write("roadmap.md", "# Product Roadmap\n");
    write("Notes/Linker.md", "See [[Plan]] and [[Product Roadmap]]\n");
    write(
      ".copper/journal/entries/2026/12/20261220-090000-aaaa.md",
      "---\ntype: journal\n---\n# Product Roadmap\nThinking about [[Plan]]\n",
    );
    indexVault(db, root);
    expect(backlinksFor(db, "roadmap.md")).toEqual([
      {
        sourcePath: "Notes/Linker.md",
        targetRaw: "Product Roadmap",
        line: 1,
        section: "",
        citation: "[[Product Roadmap]]",
        column: "See [[Plan]] and ".length,
        excerpt: "See [[Plan]] and [[Product Roadmap]]",
        targetHeading: "",
      },
    ]);
    expect(backlinksFor(db, "Plan.md").map((link) => link.sourcePath)).toEqual([
      "Notes/Linker.md",
    ]);
  });
});

it("retains distinct source lines, sections and target headings", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-citations-"));
  temps.push(root);
  const db = path.join(root, "db");
  fs.writeFileSync(path.join(root, "Guide.md"), "## Ridge");
  fs.writeFileSync(
    path.join(root, "Plan.md"),
    "# Day one\nSee [[Guide#Ridge|walk]]\n## Return\nRevisit [[Guide#Ridge]]",
  );
  indexVault(db, root);
  expect(backlinksFor(db, "Guide.md")).toEqual([
    {
      sourcePath: "Plan.md",
      targetRaw: "Guide",
      targetHeading: "Ridge",
      section: "Day one",
      line: 2,
      citation: "[[Guide#Ridge|walk]]",
      column: 4,
      excerpt: "See [[Guide#Ridge|walk]]",
    },
    {
      sourcePath: "Plan.md",
      targetRaw: "Guide",
      targetHeading: "Ridge",
      section: "Return",
      line: 4,
      citation: "[[Guide#Ridge]]",
      column: 8,
      excerpt: "Revisit [[Guide#Ridge]]",
    },
  ]);
});

it("centers the excerpt on the actual wiki link after a plain mention", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-excerpt-"));
  temps.push(root);
  const db = path.join(root, "db");
  fs.writeFileSync(path.join(root, "Plan.md"), "Plan");
  fs.writeFileSync(
    path.join(root, "Source.md"),
    `Plan ${"long text ".repeat(40)}see [[Plan]]`,
  );
  indexVault(db, root);
  expect(backlinksFor(db, "Plan.md")[0].excerpt).toContain("see [[Plan]]");
});

it("excludes literal examples while preserving the real link and its original excerpt", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-literals-"));
  temps.push(root);
  const db = path.join(root, "db");
  fs.writeFileSync(path.join(root, "Plan.md"), "## Budget");
  const real = "Example `[[Plan#Fake]]` then [[Plan#Budget|costs]]";
  fs.writeFileSync(
    path.join(root, "Source.md"),
    [
      "# Guide",
      "~~~md",
      "[[Plan#Fenced]]",
      "~~~",
      "> ```",
      "> [[Plan#Quoted]]",
      "> ```",
      "Use ``a ` [[Plan#Inline]]``",
      "Span `example",
      "[[Plan#Multiline]]`",
      real,
    ].join("\n"),
  );
  indexVault(db, root);
  expect(backlinksFor(db, "Plan.md")).toEqual([
    {
      sourcePath: "Source.md",
      targetRaw: "Plan",
      line: 11,
      section: "Guide",
      targetHeading: "Budget",
      citation: "[[Plan#Budget|costs]]",
      column: real.indexOf("[[Plan#Budget"),
      excerpt: real,
    },
  ]);
});

it("attributes a shared filename to one target and resolves it again after removal", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-duplicate-"));
  temps.push(root);
  const db = path.join(root, "db");
  for (const folder of ["Work", "Personal"]) {
    fs.mkdirSync(path.join(root, folder));
    fs.writeFileSync(path.join(root, folder, "Plan.md"), "## Budget");
  }
  fs.writeFileSync(
    path.join(root, "Source.md"),
    "[[Plan#Budget]]\n[[Work/Plan#Budget]]",
  );
  indexVault(db, root);
  const targets = (file: string) =>
    backlinksFor(db, file)
      .map((link) => link.targetRaw)
      .sort();
  expect(targets("Personal/Plan.md")).toEqual(["Plan"]);
  expect(targets("Work/Plan.md")).toEqual(["Work/Plan"]);
  fs.unlinkSync(path.join(root, "Personal/Plan.md"));
  removeIndexedPath(db, "Personal/Plan.md");
  expect(targets("Work/Plan.md")).toEqual(["Plan", "Work/Plan"]);
  expect(targets("Personal/Plan.md")).toEqual([]);
});

it("attributes citations to Markdown sections across properties, code and boards", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-sections-"));
  temps.push(root);
  const db = path.join(root, "db");
  fs.writeFileSync(path.join(root, "Guide.md"), "# Guide");
  fs.writeFileSync(
    path.join(root, "Plan.md"),
    [
      "---",
      "title: Plan",
      "---",
      "## Planning",
      "",
      "Budget",
      "------",
      "See [[Guide]]",
      "",
      "> ## Costs",
      "> See [[Guide]]",
      "",
      "~~~",
      "## Example",
      "~~~",
      "<!-- task-board -->",
      "## Done",
      "- [x] Task",
      "<!-- /task-board -->",
      "",
      "See [[Guide]]",
    ].join("\r\n"),
  );
  indexVault(db, root);
  expect(
    backlinksFor(db, "Guide.md").map(({ section, line }) => [section, line]),
  ).toEqual([
    ["Budget", 8],
    ["Costs", 11],
    ["Costs", 21],
  ]);
});

it("keeps citations under the preceding heading after a display equation and divider", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-math-"));
  temps.push(root);
  const db = path.join(root, "index.db");
  fs.writeFileSync(path.join(root, "Plan.md"), "# Plan");
  fs.writeFileSync(
    path.join(root, "Log.md"),
    "## Rates\n\n$$x$$\n---\n\nSee [[Plan#Budget]]",
  );
  indexVault(db, root);
  expect(backlinksFor(db, "Plan.md")).toMatchObject([
    { line: 6, section: "Rates", targetHeading: "Budget" },
  ]);
});

it("keeps both columns when identical citations share a short line", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-columns-"));
  temps.push(root);
  const db = path.join(root, "db");
  const line = "🌲 [[Guide#Ridge]] and [[Guide#Ridge]]";
  fs.writeFileSync(path.join(root, "Guide.md"), "## Ridge");
  fs.writeFileSync(path.join(root, "Plan.md"), line);
  indexVault(db, root);
  expect(backlinksFor(db, "Guide.md")).toMatchObject(
    [line.indexOf("[["), line.lastIndexOf("[[")].map((column) => ({
      column,
      line: 1,
      excerpt: line,
      targetHeading: "Ridge",
    })),
  );
});

it("retains full repeated links even when both excerpts end inside the alias", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-long-links-"));
  temps.push(root);
  const db = path.join(root, "db");
  const citation = `[[Guide#Ridge|${"a".repeat(180)}]]`;
  const part = `${"x".repeat(90)}${citation}`;
  const line = `${part} and ${part}`;
  fs.writeFileSync(path.join(root, "Guide.md"), "## Ridge");
  fs.writeFileSync(path.join(root, "Plan.md"), line);
  indexVault(db, root);
  expect(backlinksFor(db, "Guide.md")).toMatchObject(
    [line.indexOf("[["), line.lastIndexOf("[[")].map((column) => ({
      column,
      citation,
      excerpt: part.slice(0, 260),
    })),
  );
});
