import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseWikiLink } from "../markdown/links";
import {
  createLinkResolver,
  indexFilePath,
  indexVault,
  rebuildIndex,
} from "./indexer";

// A busy index gives up at once instead of after five seconds.
vi.mock("./db", async (original) => {
  const real = await original<typeof import("./db")>();
  return {
    ...real,
    openIndex: (file: string) => real.openIndex(file, { timeout: 20 }),
  };
});

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("indexer", () => {
  it("keeps an index that another process has locked", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-idx-busy-"));
    temps.push(dir);
    fs.writeFileSync(path.join(dir, "a.md"), "# A\n");
    const db = path.join(dir, "index.db");
    indexVault(db, dir);
    const other = new Database(db);
    other.pragma("locking_mode = EXCLUSIVE");
    other.exec("BEGIN EXCLUSIVE; CREATE TABLE mine (id)");
    expect(() => indexFilePath(db, dir, "a.md")).toThrow("locked");
    other.exec("COMMIT");
    other.close();
    const after = new Database(db);
    expect(after.prepare("SELECT count(*) AS n FROM mine").get()).toEqual({
      n: 0,
    });
    after.close();
  });

  it("indexes a filesystem-resolved file under its actual path", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-idx-alias-"));
    temps.push(dir);
    fs.mkdirSync(path.join(dir, "real"));
    fs.writeFileSync(path.join(dir, "real", "readme.md"), "# Readme\n");
    fs.symlinkSync(
      path.join(dir, "real"),
      path.join(dir, "legacy-name"),
      process.platform === "win32" ? "junction" : "dir",
    );
    const db = path.join(dir, "index.db");

    expect(indexVault(db, dir)).toBe(1);
    indexFilePath(db, dir, "legacy-name/readme.md");

    const connection = new Database(db);
    const indexedPaths = connection
      .prepare("SELECT path FROM files ORDER BY path")
      .all() as Array<{ path: string }>;
    connection.close();
    expect(indexedPaths).toEqual([{ path: "real/readme.md" }]);
  });

  it("does not incrementally index a hidden target skipped by a full walk", () => {
    const dir = fs.mkdtempSync(
      path.join(os.tmpdir(), "copper-idx-hidden-link-"),
    );
    temps.push(dir);
    fs.mkdirSync(path.join(dir, ".hidden"));
    fs.writeFileSync(path.join(dir, ".hidden", "note.md"), "# Hidden\n");
    fs.symlinkSync(
      path.join(dir, ".hidden"),
      path.join(dir, "visible-alias"),
      process.platform === "win32" ? "junction" : "dir",
    );
    const db = path.join(dir, "index.db");

    expect(indexVault(db, dir)).toBe(0);
    indexFilePath(db, dir, "visible-alias/note.md");

    const connection = new Database(db);
    const indexedPaths = connection
      .prepare("SELECT path FROM files ORDER BY path")
      .all() as Array<{ path: string }>;
    connection.close();
    expect(indexedPaths).toEqual([]);
  });

  it("does not index Markdown aliases to non-Markdown targets", (context) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-idx-file-link-"));
    temps.push(dir);
    const aliases = [
      ["plain.txt", "plain.md"],
      ["attachment.png", "attachment.md"],
    ];
    for (const [target, alias] of aliases) {
      fs.writeFileSync(path.join(dir, target), "not a Markdown note");
      try {
        fs.symlinkSync(path.join(dir, target), path.join(dir, alias), "file");
      } catch (error) {
        if (
          ["EACCES", "EPERM", "ENOTSUP"].includes(
            (error as NodeJS.ErrnoException).code ?? "",
          )
        ) {
          context.skip();
          return;
        }
        throw error;
      }
    }

    const db = path.join(dir, "index.db");
    expect(indexVault(db, dir)).toBe(0);
    for (const [, alias] of aliases) {
      indexFilePath(db, dir, alias);
    }

    const connection = new Database(db);
    const indexedPaths = connection
      .prepare("SELECT path FROM files ORDER BY path")
      .all() as Array<{ path: string }>;
    connection.close();
    expect(indexedPaths).toEqual([]);
  });

  it("preserves distinct case and Unicode names on filesystems that support them", (context) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-idx-names-"));
    temps.push(dir);
    const names = ["README.md", "readme.md", "café.md", "cafe\u0301.md"];
    for (const [index, name] of names.entries()) {
      fs.writeFileSync(path.join(dir, name), `# Note ${index}\n`);
    }
    const entries = new Set(fs.readdirSync(dir));
    if (!names.every((name) => entries.has(name))) {
      context.skip();
      return;
    }

    const db = path.join(dir, "index.db");
    expect(indexVault(db, dir)).toBe(names.length);
    for (const name of names) {
      indexFilePath(db, dir, name);
    }

    const connection = new Database(db);
    const indexedPaths = connection
      .prepare("SELECT path FROM files ORDER BY path")
      .all() as Array<{ path: string }>;
    connection.close();
    expect(indexedPaths.map(({ path: filePath }) => filePath).sort()).toEqual(
      names.sort(),
    );
  });

  it("keeps the directory entry spelling for Unicode-normalized aliases", (context) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-idx-unicode-"));
    temps.push(dir);
    const actualName = "cafe\u0301.md";
    const aliasName = "café.md";
    fs.writeFileSync(path.join(dir, actualName), "# Café\n");
    if (!fs.existsSync(path.join(dir, aliasName))) {
      context.skip();
      return;
    }

    const db = path.join(dir, "index.db");
    expect(indexVault(db, dir)).toBe(1);
    indexFilePath(db, dir, aliasName);

    const connection = new Database(db);
    const indexedPaths = connection
      .prepare("SELECT path FROM files ORDER BY path")
      .all() as Array<{ path: string }>;
    connection.close();
    expect(indexedPaths).toEqual([{ path: actualName }]);
  });

  it("rebuilds from markdown after db delete", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-idx-"));
    temps.push(dir);
    fs.writeFileSync(
      path.join(dir, "hello.md"),
      "# Hello\nSee [[Other]] #tag\n",
    );
    const db = path.join(dir, "index.db");
    expect(indexVault(db, dir)).toBe(1);
    fs.unlinkSync(db);
    expect(rebuildIndex(db, dir)).toBe(1);
  });

  it("skips unchanged files and drops deleted paths", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-idx2-"));
    temps.push(dir);
    fs.writeFileSync(path.join(dir, "keep.md"), "# Keep\n");
    fs.writeFileSync(path.join(dir, "gone.md"), "# Gone\n");
    const db = path.join(dir, "index.db");
    expect(indexVault(db, dir)).toBe(2);
    expect(indexVault(db, dir)).toBe(0);
    fs.unlinkSync(path.join(dir, "gone.md"));
    indexVault(db, dir);
    const connection = new Database(db);
    const count = connection
      .prepare("SELECT count(*) as n FROM files")
      .get() as {
      n: number;
    };
    connection.close();
    expect(count.n).toBe(1);
  });

  it("indexes issue and project frontmatter but not unmarked Tasks files", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-idx-tasks-"));
    temps.push(dir);
    fs.mkdirSync(path.join(dir, "Tasks", "Issues"), { recursive: true });
    fs.mkdirSync(path.join(dir, "Tasks", "Projects"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "Tasks", "Issues", "COPP-1-board.md"),
      "---\ntype: issue\nid: COPP-1\nstatus: todo\npriority: none\nrank: V\nlabels:\n  - ui\n---\n# Board\n",
    );
    fs.writeFileSync(
      path.join(dir, "Tasks", "Projects", "copper.md"),
      "---\ntype: project\nid: copper\nstatus: started\n---\n# Copper\n",
    );
    fs.writeFileSync(
      path.join(dir, "Tasks", "Issues", "meeting.md"),
      "# Meeting\nOrdinary note.\n",
    );
    const dbPath = path.join(dir, "index.db");
    expect(indexVault(dbPath, dir)).toBe(3);
    const connection = new Database(dbPath);
    const tasks = connection
      .prepare("SELECT id, kind FROM tasks ORDER BY id")
      .all() as Array<{ id: string; kind: string }>;
    const files = connection
      .prepare("SELECT count(*) as n FROM files")
      .get() as { n: number };
    const fts = connection
      .prepare("SELECT count(*) as n FROM fts_notes")
      .get() as { n: number };
    connection.close();
    expect(tasks).toEqual([
      { id: "COPP-1", kind: "issue" },
      { id: "copper", kind: "project" },
    ]);
    expect(files.n).toBe(3);
    expect(fts.n).toBe(3);
  });
});

describe("createLinkResolver", () => {
  // Independent linear scan in editor priority order.
  function reference(
    files: Array<{ path: string; title: string }>,
    raw: string,
  ): string | undefined {
    const [note] = parseWikiLink(raw);
    const cleaned = note.trim().replaceAll("\\", "/");
    if (!cleaned) return undefined;
    const lower = cleaned.toLowerCase();
    const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
    const candidates = /\.(md|markdown)$/i.test(cleaned)
      ? [cleaned]
      : [`${cleaned}.md`, `${cleaned}.markdown`];
    for (const full of [true, false]) {
      for (const sensitive of [true, false]) {
        const normalize = (value: string) =>
          sensitive ? value : value.toLowerCase();
        for (const candidate of candidates) {
          const name = normalize(candidate);
          const match = sorted.find(({ path }) =>
            full
              ? normalize(path) === name
              : normalize(path).endsWith(`/${name}`),
          );
          if (match) return match.path;
        }
      }
    }
    return (
      sorted.find(
        (file) => path.parse(file.path).name.toLowerCase() === lower,
      ) ?? sorted.find((file) => file.title.toLowerCase() === lower)
    )?.path;
  }

  it("keeps differently cased paths distinct before falling back", () => {
    const resolve = createLinkResolver(
      ["Work/Plan.md", "Work/plan.md", "A/Work/PLAN.md"].map((path) => ({
        path,
        title: "Budget",
      })),
    );
    expect(resolve("Work/Plan.md#Budget")).toBe("Work/Plan.md");
    expect(resolve("Work/plan.md#Budget")).toBe("Work/plan.md");
    expect(resolve("Work/Plan")).toBe("Work/Plan.md");
    expect(resolve("Work/plan")).toBe("Work/plan.md");
    expect(resolve("Plan")).toBe("Work/Plan.md");
    expect(resolve("plan")).toBe("Work/plan.md");
    expect(resolve("PLAN")).toBe("A/Work/PLAN.md");
    expect(resolve("Work/PLAN")).toMatch(/^Work\/[Pp]lan\.md$/);
  });

  it("matches the linear scan for every precedence rule", () => {
    const files = [
      { path: "Zeta/Plan.md", title: "Roadmap" },
      { path: "alpha/plan.md", title: "Alpha plan" },
      { path: "Projects/Copper/plan.md", title: "Copper Plan" },
      { path: "Copper/plan.md", title: "Plan" },
      { path: "notes/Read Me.markdown", title: "Readme" },
      { path: "a/b/c.md", title: "Deep" },
      { path: "b/c.md", title: "Shallow" },
      { path: "Inbox.md", title: "roadmap" },
      {
        path: ".copper/journal/entries/2026/12/20261220-094201-a1b2.md",
        title: "x",
      },
    ];
    const targets = [
      "plan",
      "Plan",
      "PLAN.md",
      "Copper/plan",
      "Projects/Copper/plan.md",
      "copper/plan",
      "c",
      "b/c",
      "a/b/c",
      "Read Me",
      "notes/Read Me.markdown",
      "roadmap",
      "Roadmap",
      "Copper Plan",
      "Deep",
      "missing",
      "  ",
      "Plan#Heading",
      "Plan|alias",
      "Projects\\Copper\\plan",
      "20261220-094201-a1b2",
      "",
    ];
    const resolve = createLinkResolver(files);
    for (const target of targets) {
      expect(resolve(target), target).toBe(reference(files, target));
    }
  });
});
