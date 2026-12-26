import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  changeTodoLine,
  findTodos,
  isDay,
  parseTodo,
  replaceTodo,
} from "../../shared/note-todos";
import { indexFilePath, indexVault } from "./index/indexer";
import { changeNoteTodo, listNoteTodos, todoToIssue } from "./note-todos";
import { listIssues } from "./tasks/service";

let parent: string;
let root: string;
let db: string;
beforeEach(() => {
  parent = fs.mkdtempSync(path.join(os.tmpdir(), "copper-todos-"));
  root = path.join(parent, "Vault");
  db = path.join(parent, "index.db");
  fs.mkdirSync(root);
});
afterEach(() => fs.rmSync(parent, { recursive: true, force: true }));
function write(relative: string, text: string) {
  fs.mkdirSync(path.join(root, path.dirname(relative)), { recursive: true });
  fs.writeFileSync(path.join(root, relative), text);
}
const read = (relative: string) =>
  fs.readFileSync(path.join(root, relative), "utf8");

describe("reading to-dos", () => {
  it("reads the date, priority and tags", () => {
    expect(
      parseTodo(
        "  - [ ] Call Sam #work [due:: 2026-12-31] [priority:: High]",
        3,
      ),
    ).toMatchObject({
      line: 3,
      text: "Call Sam #work",
      done: false,
      due: "2026-12-31",
      priority: "high",
      tags: ["work"],
    });
    expect(parseTodo("1. [X] Pay 📅 2026-01-05", 1)).toMatchObject({
      text: "Pay",
      done: true,
      due: "2026-01-05",
    });
    expect(parseTodo("- [ ] Odd [due:: 2026-02-31]", 1)?.due).toBeNull();
    expect(parseTodo("- [ ]  ", 1)).toBeNull();
    expect(parseTodo("- [link](x)", 1)).toBeNull();
    expect(isDay("2028-02-29")).toBe(true);
  });

  it("keeps a block id at the end of its line", () => {
    const raw = "- [ ] Call Ann ^abc123\r";
    expect(parseTodo(raw, 1)?.text).toBe("Call Ann");
    const planned = changeTodoLine(raw, { due: "2027-01-02", priority: "low" });
    expect(planned).toBe(
      "- [ ] Call Ann [due:: 2027-01-02] [priority:: low] ^abc123\r",
    );
    expect(parseTodo(planned, 1)).toMatchObject({
      text: "Call Ann",
      due: "2027-01-02",
      priority: "low",
    });
    expect(changeTodoLine(planned, { due: null, priority: null })).toBe(raw);
    expect(replaceTodo(raw, "Call Ann (X-1)")).toBe(
      "- Call Ann (X-1) ^abc123\r",
    );
  });

  it("skips properties, code and task boards", () => {
    const source = [
      "---",
      "a: |",
      "  - [ ] property",
      "---",
      "- [ ] one",
      "```",
      "- [ ] code",
      "```",
      "<!-- task-board -->",
      "## To do",
      "- [ ] card",
      "<!-- /task-board -->",
      "> - [ ] two\r",
    ].join("\n");
    expect(findTodos(source).map(({ line, text }) => [line, text])).toEqual([
      [5, "one"],
      [13, "two"],
    ]);
  });

  it("changes only the field that is asked for", () => {
    const raw = "* [ ] Call [due:: 2026-01-01] Sam\r";
    expect(changeTodoLine(raw, { done: true })).toBe(
      "* [x] Call [due:: 2026-01-01] Sam\r",
    );
    expect(changeTodoLine(raw, { due: "2026-02-02" })).toBe(
      "* [ ] Call Sam [due:: 2026-02-02]\r",
    );
    expect(changeTodoLine(raw, { due: null, priority: "low" })).toBe(
      "* [ ] Call Sam [priority:: low]\r",
    );
    expect(changeTodoLine("- [X] a", { done: true })).toBe("- [X] a");
  });

  it("replaces every date and priority that a line has", () => {
    const raw =
      "- [ ] Call [due:: 2026-01-02] Sam [due:: 2026-01-05] 📅 2026-01-06 📅 2026-01-07 [priority:: low] [priority:: high]";
    expect(changeTodoLine(raw, { due: "2027-01-01", priority: "urgent" })).toBe(
      "- [ ] Call Sam [due:: 2027-01-01] [priority:: urgent]",
    );
    expect(changeTodoLine(raw, { due: null, priority: null })).toBe(
      "- [ ] Call Sam",
    );
  });
});

describe("to-dos of a Vault", () => {
  it("follows edits and leaves out issues, archive and hidden folders", () => {
    write("a.md", "# Alpha\n- [ ] one\n- [x] two\n");
    write("Secret/b.md", "- [ ] hidden\n");
    write("Archive/c.md", "- [ ] old\n");
    write(".copper/tasks/issues/X-1-x.md", "- [ ] issue\n");
    indexVault(db, root);
    const texts = () =>
      listNoteTodos(db, ["Secret"]).map(({ title, text }) => [title, text]);
    expect(texts()).toEqual([
      ["Alpha", "one"],
      ["Alpha", "two"],
    ]);
    write("a.md", "# Alpha\n- [ ] three\n");
    indexFilePath(db, root, "a.md");
    expect(texts()).toEqual([["Alpha", "three"]]);
    fs.rmSync(path.join(root, "a.md"));
    indexFilePath(db, root, "a.md");
    expect(texts()).toEqual([]);
  });

  it("finds a line that moved and picks the nearest of equal ones", () => {
    write("a.md", "- [ ] same\n\nnew\n\n- [ ] same\nend");
    changeNoteTodo(
      root,
      { path: "a.md", line: 4, raw: "- [ ] same" },
      { done: true },
    );
    expect(read("a.md")).toBe("- [ ] same\n\nnew\n\n- [x] same\nend");
  });

  it("writes nothing when the to-do is gone", () => {
    write("a.md", "- [ ] other\n");
    expect(() =>
      changeNoteTodo(
        root,
        { path: "a.md", line: 1, raw: "- [ ] one" },
        { done: true },
      ),
    ).toThrow(/changed in its note/);
    expect(read("a.md")).toBe("- [ ] other\n");
  });

  it("turns a to-do into an issue once", () => {
    const raw = "- [ ] Call Sam #work [due:: 2026-12-31] [priority:: high]";
    write("Work/a b.md", `Intro\n${raw}\n`);
    indexVault(db, root);
    const place = { path: "Work/a b.md", line: 2, raw };
    const { issue } = todoToIssue(root, db, place, "TEST");
    expect(issue).toMatchObject({
      title: "Call Sam #work",
      due: "2026-12-31",
      priority: "high",
      labels: ["work"],
    });
    expect(issue.body).toContain("[[a b]]");
    const line = read("Work/a b.md").split("\n")[1] ?? "";
    expect(line).toMatch(/^- Call Sam #work \(\[TEST-1\]\(\.\.\/\.copper\//);
    indexFilePath(db, root, "Work/a b.md");
    expect(listNoteTodos(db)).toEqual([]);
    expect(() => todoToIssue(root, db, place, "TEST")).toThrow();
    expect(listIssues(db)).toHaveLength(1);
  });
});
