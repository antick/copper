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
      { sourcePath: "Notes/Linker.md", targetRaw: "Product Roadmap" },
    ]);
    expect(backlinksFor(db, "Plan.md").map((link) => link.sourcePath)).toEqual([
      "Notes/Linker.md",
    ]);
  });
});
