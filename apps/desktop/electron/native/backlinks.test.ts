import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { backlinksFor } from "./backlinks";
import { indexVault } from "./index/indexer";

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
      excerpt: "See [[Guide#Ridge|walk]]",
    },
    {
      sourcePath: "Plan.md",
      targetRaw: "Guide",
      targetHeading: "Ridge",
      section: "Return",
      line: 4,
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
