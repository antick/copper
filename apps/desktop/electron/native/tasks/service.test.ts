import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compareTaskOrder } from "../../../shared/task-order";
import { archiveFile, trashPath } from "../files/service";
import { indexFilePath } from "../index/indexer";
import { parseFrontmatter, writeFrontmatter } from "../markdown/frontmatter";
import { createProject, listProjects } from "./project-service";
import {
  addIssueComment,
  createIssue,
  deleteIssueComment,
  getIssue,
  listIssues,
  moveIssue,
  updateIssue,
  updateIssueComment,
} from "./service";

const temps: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function vault(): { root: string; db: string } {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "copper-parent-"));
  temps.push(parent);
  const root = path.join(parent, "Copper");
  fs.mkdirSync(root);
  return { root, db: path.join(root, "index.db") };
}

describe("tasks service", () => {
  it("preserves indented Journal examples when creating issues", () => {
    const input = {
      title: "Example",
      body: "    - [ ] code\n",
      journalSource:
        ".copper/journal/entries/2026/12/20261220-090000-abcd.md@" +
        "a".repeat(64),
    };
    const { root, db } = vault();
    const issue = createIssue(root, db, input);
    expect(issue).toMatchObject({ body: "# Example\n\n    - [ ] code\n" });
  });

  it("scans unrelated notes only once during conversion and retry", () => {
    const { root, db } = vault();
    const note = path.join(root, "other.md");
    fs.writeFileSync(note, "ordinary note");
    const reads = vi.spyOn(fs, "readFileSync");
    const input = {
      title: "Capture",
      journalSource:
        ".copper/journal/entries/2026/12/20261220-090000-abcd.md@" +
        "a".repeat(64),
    };
    const issue = createIssue(root, db, input);
    expect(reads.mock.calls.filter(([file]) => file === note)).toHaveLength(1);
    reads.mockClear();
    expect(createIssue(root, db, input)).toEqual(issue);
    expect(reads.mock.calls.filter(([file]) => file === note)).toHaveLength(1);
  });

  it("reuses a Journal conversion from disk after an issue update", () => {
    const { root, db } = vault();
    const input = {
      title: "Capture",
      journalSource:
        ".copper/journal/entries/2026/12/20261220-090000-abcd.md@" +
        "a".repeat(64),
    };
    const issue = createIssue(root, db, input);
    updateIssue(root, db, issue.id, { title: "Edited" });
    expect(createIssue(root, db, input).id).toBe(issue.id);
    expect(listIssues(db)).toHaveLength(1);
    expect(createIssue(root, db, { title: "Capture" }).id).not.toBe(issue.id);
  });

  it("creates an issue in lowercase hidden task storage", () => {
    const { root, db } = vault();
    const issue = createIssue(root, db, { title: "Fast board" });
    expect(issue.id).toBe("ISSUE-1");
    expect(issue.status).toBe("todo");
    expect(issue.priority).toBe("none");
    expect(issue.path.startsWith(".copper/tasks/issues/")).toBe(true);
    expect(fs.existsSync(path.join(root, ".copper/tasks"))).toBe(true);
    expect(listIssues(db).map((item) => item.id)).toEqual(["ISSUE-1"]);
  });

  it("keeps compact hash identifiers stable through lookup and updates", () => {
    const { root, db } = vault();
    const issue = createIssue(root, db, { title: "Hash issue" }, "#");
    const originalPath = issue.path;
    expect(issue.id).toBe("#1");
    expect(getIssue(root, "#1").id).toBe("#1");
    const updated = updateIssue(root, db, "#1", { title: "Renamed hash" });
    expect(updated.id).toBe("#1");
    expect(updated.path).toBe(originalPath);
    expect(fs.existsSync(path.join(root, originalPath))).toBe(true);
  });

  it("creates a duplicate immediately after the source issue", () => {
    const { root, db } = vault();
    const first = createIssue(root, db, { title: "A" });
    const third = createIssue(root, db, { title: "C" });
    const copy = createIssue(root, db, {
      title: "A",
      afterId: first.id,
    });
    expect(
      listIssues(db)
        .filter((issue) => issue.status === "todo")
        .map((issue) => issue.id),
    ).toEqual([first.id, copy.id, third.id]);
    expect(copy.rank > first.rank && copy.rank < third.rank).toBe(true);
  });

  it("writes an optional description on create", () => {
    const { root, db } = vault();
    const issue = createIssue(root, db, {
      title: "With body",
      body: "Repro steps",
      priority: "high",
      labels: ["ui"],
    });
    const source = fs.readFileSync(path.join(root, issue.path), "utf8");
    expect(issue.priority).toBe("high");
    expect(issue.labels).toEqual(["ui"]);
    expect(source).toContain("# With body");
    expect(source).toContain("Repro steps");
  });

  it("normalizes malformed comments while preserving order and extra metadata", () => {
    const { root, db } = vault();
    const issue = createIssue(root, db, {
      title: "Comments",
      body: "Keep **this** description.",
    });
    const file = path.join(root, issue.path);
    const source = fs.readFileSync(file, "utf8");
    const parsed = parseFrontmatter(source);
    parsed.values.assignee = "example-user";
    parsed.values.comments = [
      {
        id: "first",
        body: "First",
        created: "2026-08-30T10:00:00.000Z",
        updated: "2026-08-30T10:00:00.000Z",
      },
      { id: "missing-body", created: "2026-08-30T10:01:00.000Z" },
      "not a comment",
      {
        id: "second",
        body: "Second",
        created: "2026-08-30T10:02:00.000Z",
        updated: "2026-08-30T10:02:00.000Z",
      },
    ];
    fs.writeFileSync(file, writeFrontmatter(parsed, source));
    indexFilePath(db, root, issue.path);

    expect(getIssue(root, issue.id).comments).toEqual([
      {
        id: "first",
        body: "First",
        created: "2026-08-30T10:00:00.000Z",
        updated: "2026-08-30T10:00:00.000Z",
      },
      {
        id: "second",
        body: "Second",
        created: "2026-08-30T10:02:00.000Z",
        updated: "2026-08-30T10:02:00.000Z",
      },
    ]);
    const updated = addIssueComment(root, db, issue.id, "Third");
    const written = parseFrontmatter(fs.readFileSync(file, "utf8"));
    expect(updated.comments).toHaveLength(3);
    expect(written.values.assignee).toBe("example-user");
    expect(written.body).toBe(issue.body);
  });

  it("adds, edits, and deletes comments without changing the description", () => {
    const { root, db } = vault();
    const issue = createIssue(root, db, {
      title: "Comment lifecycle",
      body: "Description stays intact.",
    });
    const file = path.join(root, issue.path);
    const body = parseFrontmatter(fs.readFileSync(file, "utf8")).body;
    const first = addIssueComment(root, db, issue.id, " First comment ");
    const second = addIssueComment(root, db, issue.id, "Second comment");
    expect(first.comments).toHaveLength(1);
    expect(first.comments?.[0]).toMatchObject({
      created: first.updated,
      updated: first.updated,
    });
    expect(second.comments).toHaveLength(2);
    expect(second.comments?.map(({ body: text }) => text)).toEqual([
      "First comment",
      "Second comment",
    ]);
    expect(listIssues(db).find(({ id }) => id === issue.id)?.updated).toBe(
      second.updated,
    );

    const firstId = first.comments?.[0]?.id;
    const secondId = second.comments?.[1]?.id;
    expect(firstId).toBeTruthy();
    expect(secondId).toBeTruthy();
    const edited = updateIssueComment(
      root,
      db,
      issue.id,
      firstId as string,
      "Edited first comment",
    );
    expect(edited.comments?.map(({ body: text }) => text)).toEqual([
      "Edited first comment",
      "Second comment",
    ]);
    expect(edited.comments?.[0]?.updated).toBe(edited.updated);
    const deleted = deleteIssueComment(root, db, issue.id, secondId as string);
    expect(deleted.comments).toHaveLength(1);
    expect(listIssues(db).find(({ id }) => id === issue.id)?.updated).toBe(
      deleted.updated,
    );
    expect(parseFrontmatter(fs.readFileSync(file, "utf8")).body).toBe(body);
  });

  it("rejects empty comments and leaves bytes unchanged for missing comments", () => {
    const { root, db } = vault();
    const issue = createIssue(root, db, { title: "Comment errors" });
    const file = path.join(root, issue.path);
    const before = fs.readFileSync(file, "utf8");
    expect(() => addIssueComment(root, db, issue.id, " \n ")).toThrow(
      "Comment body is required",
    );
    expect(() =>
      updateIssueComment(root, db, issue.id, "missing", "replacement"),
    ).toThrow("Comment missing was not found");
    expect(() => deleteIssueComment(root, db, issue.id, "missing")).toThrow(
      "Comment missing was not found",
    );
    expect(fs.readFileSync(file, "utf8")).toBe(before);
  });

  it("updates fields and preserves extra frontmatter", () => {
    const { root, db } = vault();
    const issue = createIssue(root, db, { title: "Board" });
    const file = path.join(root, issue.path);
    const parsed = parseFrontmatter(fs.readFileSync(file, "utf8"));
    parsed.values.assignee = "example-user";
    fs.writeFileSync(
      file,
      writeFrontmatter(parsed, fs.readFileSync(file, "utf8")),
    );
    indexFilePath(db, root, issue.path);
    const updated = updateIssue(root, db, issue.id, { status: "in_progress" });
    expect(updated.status).toBe("in_progress");
    const again = parseFrontmatter(
      fs.readFileSync(path.join(root, updated.path), "utf8"),
    );
    expect(again.values.assignee).toBe("example-user");
    expect(again.body).toContain("Board");
  });

  it("moves an issue by rewriting only that file", () => {
    const { root, db } = vault();
    const first = createIssue(root, db, { title: "A" });
    const second = createIssue(root, db, { title: "B" });
    const firstBytes = fs.readFileSync(path.join(root, first.path));
    const secondBytes = fs.readFileSync(path.join(root, second.path));
    const moved = moveIssue(root, db, first.id, {
      status: "done",
      afterId: null,
      beforeId: null,
    });
    expect(moved.status).toBe("done");
    expect(fs.readFileSync(path.join(root, second.path))).toEqual(secondBytes);
    expect(
      fs.readFileSync(path.join(root, first.path)).equals(firstBytes),
    ).toBe(false);
    expect(listIssues(db).find((item) => item.id === second.id)?.status).toBe(
      "todo",
    );
  });

  it("inserts after a card without colliding with its next neighbor", () => {
    const { root, db } = vault();
    const cards = ["A", "B", "C", "D"].map((title) =>
      createIssue(root, db, { title }),
    );
    moveIssue(root, db, cards[3].id, { afterId: cards[1].id });
    expect(listIssues(db).map((issue) => issue.id)).toEqual([
      cards[0].id,
      cards[1].id,
      cards[3].id,
      cards[2].id,
    ]);
    expect(new Set(listIssues(db).map((issue) => issue.rank)).size).toBe(4);
  });

  it("inserts before a card using its previous neighbor", () => {
    const { root, db } = vault();
    const cards = ["A", "B", "C", "D"].map((title) =>
      createIssue(root, db, { title }),
    );
    moveIssue(root, db, cards[0].id, { beforeId: cards[3].id });
    expect(listIssues(db).map((issue) => issue.id)).toEqual([
      cards[1].id,
      cards[2].id,
      cards[0].id,
      cards[3].id,
    ]);
  });

  it("appends a card when moving to a populated column without anchors", () => {
    const { root, db } = vault();
    const first = createIssue(root, db, { title: "A" });
    const second = createIssue(root, db, { title: "B" });
    const moved = createIssue(root, db, { title: "Moved", status: "done" });
    moveIssue(root, db, moved.id, { status: "todo" });
    expect(listIssues(db).map((issue) => issue.id)).toEqual([
      first.id,
      second.id,
      moved.id,
    ]);
  });

  it.each(["0", "A"])(
    "repairs existing ranks when inserting before %s",
    (rank) => {
      const { root, db } = vault();
      const first = createIssue(root, db, { title: "A", body: "Keep me" });
      const second = createIssue(root, db, { title: "B" });
      const moved = createIssue(root, db, { title: "Moved" });
      updateIssue(root, db, first.id, { rank });
      updateIssue(root, db, second.id, { rank: "A" });
      moveIssue(root, db, moved.id, {
        afterId: rank === "A" ? first.id : null,
        beforeId: rank === "A" ? second.id : first.id,
      });
      expect(listIssues(db).map((issue) => issue.id)).toEqual(
        rank === "A"
          ? [first.id, moved.id, second.id]
          : [moved.id, first.id, second.id],
      );
      expect(getIssue(root, first.id).body).toContain("Keep me");
      expect(getIssue(root, moved.id).rank).toBe(
        listIssues(db).find((issue) => issue.id === moved.id)?.rank,
      );
    },
  );

  it("retains the requested order through repeated moves to the top", () => {
    const { root, db } = vault();
    let cards = ["A", "B", "C", "D"].map((title) =>
      createIssue(root, db, { title }),
    );
    for (let move = 0; move < 40; move += 1) {
      const last = cards[cards.length - 1];
      moveIssue(root, db, last.id, { beforeId: cards[0].id });
      cards = [last, ...cards.slice(0, -1)];
      expect(listIssues(db).map((issue) => issue.id)).toEqual(
        cards.map((issue) => issue.id),
      );
    }
  });

  it("persists board drop positions across repeated mixed-case moves", () => {
    const { root, db } = vault();
    const cards = ["A", "B", "C", "D"].map((title) =>
      createIssue(root, db, { title }),
    );
    let expected = cards.map(({ id }) => id);
    for (let move = 0; move < 30; move += 1) {
      const from = move % expected.length;
      const to = (from + 2) % expected.length;
      const id = expected[from];
      const over = expected[to];
      const rows = listIssues(db).sort(compareTaskOrder);
      expect(rows.map((issue) => issue.id)).toEqual(expected);
      moveIssue(
        root,
        db,
        id,
        from < to ? { afterId: over } : { beforeId: over },
      );
      expected = expected.filter((item) => item !== id);
      expected.splice(to, 0, id);
      expect(listIssues(db).map((issue) => issue.id)).toEqual(expected);
      expect(new Set(listIssues(db).map((issue) => issue.rank)).size).toBe(4);
      for (const issue of listIssues(db)) {
        expect(getIssue(root, issue.id).rank).toBe(issue.rank);
      }
    }
  });

  it("restores repaired files when saving the dropped card fails", () => {
    const { root, db } = vault();
    const first = createIssue(root, db, { title: "A" });
    const moved = createIssue(root, db, { title: "Moved" });
    updateIssue(root, db, first.id, { rank: "0" });
    const originals = listIssues(db).map((issue) => ({
      ...issue,
      source: fs.readFileSync(path.join(root, issue.path), "utf8"),
    }));
    const rename = fs.renameSync;
    vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (path.basename(String(to)) === path.basename(moved.path)) {
        throw new Error("Disk is busy");
      }
      rename(from, to);
    });
    expect(() => moveIssue(root, db, moved.id, { beforeId: first.id })).toThrow(
      "Disk is busy",
    );
    for (const original of originals) {
      expect(fs.readFileSync(path.join(root, original.path), "utf8")).toBe(
        original.source,
      );
      expect(listIssues(db).find(({ id }) => id === original.id)?.rank).toBe(
        original.rank,
      );
    }
  });

  it("reverts a failed status write", () => {
    const { root, db } = vault();
    const issue = createIssue(root, db, { title: "Locked" });
    const issuesDir = path.join(root, ".copper", "tasks", "issues");
    fs.chmodSync(issuesDir, 0o555);
    expect(() => updateIssue(root, db, issue.id, { status: "done" })).toThrow();
    fs.chmodSync(issuesDir, 0o755);
    expect(getIssue(root, issue.id).status).toBe("todo");
  });

  it("drops archived issues from the list", () => {
    const { root, db } = vault();
    const issue = createIssue(root, db, { title: "Old" });
    const archived = archiveFile(root, issue.path);
    indexFilePath(db, root, issue.path);
    indexFilePath(db, root, archived);
    expect(listIssues(db).map((item) => item.id)).toEqual([]);
  });

  it("can discover issues archived by Tasks and Notes", () => {
    const { root, db } = vault();
    const taskArchived = createIssue(root, db, { title: "Tasks archive" });
    const notesArchived = createIssue(root, db, { title: "Notes archive" });
    const taskArchivePath = archiveFile(root, taskArchived.path);
    const notesArchivePath = `Archive/${notesArchived.path}`;
    fs.mkdirSync(path.dirname(path.join(root, notesArchivePath)), {
      recursive: true,
    });
    fs.renameSync(
      path.join(root, notesArchived.path),
      path.join(root, notesArchivePath),
    );
    indexFilePath(db, root, taskArchived.path);
    indexFilePath(db, root, taskArchivePath);
    indexFilePath(db, root, notesArchived.path);
    indexFilePath(db, root, notesArchivePath);

    expect(listIssues(db)).toEqual([]);
    expect(
      listIssues(db, { includeArchived: true })
        .map((issue) => issue.id)
        .sort(),
    ).toEqual([taskArchived.id, notesArchived.id].sort());
  });

  it("drops trashed issues from the list", async () => {
    const { root, db } = vault();
    const issue = createIssue(root, db, { title: "Gone" });
    await trashPath(root, issue.path, async (absolute) => {
      fs.rmSync(absolute, { force: true });
    });
    indexFilePath(db, root, issue.path);
    expect(listIssues(db).map((item) => item.id)).toEqual([]);
  });

  it("creates a project and lists empty counts", () => {
    const { root, db } = vault();
    const project = createProject(root, db, { name: "Copper" });
    expect(project.id).toBe("copper");
    expect(project.status).toBe("planned");
    expect(listProjects(db)[0]?.counts.todo).toBe(0);
    expect(fs.existsSync(path.join(root, ".copper/tasks"))).toBe(true);
  });
});
