import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { indexVault, removeIndexedPath } from "../index/indexer";
import { changeNoteTodo } from "../note-todos";
import { readActivity } from "./activity";
import {
  answerIssue,
  claimIssue,
  handToUser,
  releaseIssue,
} from "./issue-work";
import {
  createProject,
  listProjects,
  updateProject,
  updateProjectWorkflow,
} from "./project-service";
import {
  addIssueComment,
  createIssue,
  getIssue,
  listIssues,
  moveIssue,
  updateIssue,
} from "./service";

/** Runs once when a change waits for the lock, as another program would. */
const race = vi.hoisted(() => ({ run: undefined as (() => void) | undefined }));
vi.mock("./creation-lock", async (load) => {
  const real = await load<typeof import("./creation-lock")>();
  return {
    ...real,
    withCreationLock: <T>(db: string, work: () => T) => {
      const { run } = race;
      race.run = undefined;
      run?.();
      return real.withCreationLock(db, work);
    },
  };
});

let parent = "";
let root = "";
let db = "";
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 9), toFake: ["Date"] });
  parent = fs.mkdtempSync(path.join(os.tmpdir(), "copper-work-"));
  root = path.join(parent, "Vault");
  fs.mkdirSync(root);
  db = path.join(parent, "index.db");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  fs.rmSync(parent, { recursive: true, force: true });
});
const add = (title: string, input = {}) =>
  createIssue(root, db, { title, ...input });
const source = (id: string) =>
  fs.readFileSync(path.join(root, getIssue(root, id).path), "utf8");

describe("issue fields", () => {
  it("writes no new keys for an issue without them", () => {
    const issue = add("Plain");
    updateIssue(root, db, issue.id, { title: "Plain two" });
    expect(source(issue.id)).not.toMatch(
      /parent|blocked_by|planned|repeat|estimate|claimed|waiting/,
    );
  });

  it("saves, lists and removes them", () => {
    const top = add("Top");
    const one = add("One", {
      parent: top.id,
      planned: "2026-12-29",
      estimate: 45,
      repeat: "every week",
    });
    const fields = {
      parent: top.id,
      planned: "2026-12-29",
      estimate: 45,
      repeat: "every week",
    };
    expect(one).toMatchObject(fields);
    expect(listIssues(db).find(({ id }) => id === one.id)).toMatchObject(
      fields,
    );
    updateIssue(root, db, one.id, {
      parent: null,
      planned: null,
      repeat: null,
    });
    expect(source(one.id)).not.toMatch(/parent|planned|repeat/);
  });

  it.each([
    [{ planned: "tomorrow" }, "planned day"],
    [{ repeat: "every full moon" }, "does not know the repeat"],
    [{ estimate: 0 }, "1 to 1440"],
    [{ parent: "ISSUE-99" }, "ISSUE-99 was not found"],
  ])("refuses %j and changes no file", (input, message) => {
    const issue = add("Task");
    const before = source(issue.id);
    expect(() => updateIssue(root, db, issue.id, input)).toThrow(message);
    expect(source(issue.id)).toBe(before);
  });

  it("searches the notes once for a change", () => {
    const { id } = add("Task");
    const other = add("Other");
    // Every search starts at the top of the Vault.
    const list = vi.spyOn(fs, "readdirSync");
    const searches = (change: () => unknown) => {
      list.mockClear();
      change();
      return list.mock.calls.filter(([place]) => place === root).length;
    };
    expect(
      searches(() => updateIssue(root, db, id, { priority: "high" })),
    ).toBe(1);
    expect(searches(() => updateIssue(root, db, id, { status: "done" }))).toBe(
      1,
    );
    expect(
      searches(() => moveIssue(root, db, id, { status: other.status })),
    ).toBe(1);
    expect(searches(() => addIssueComment(root, db, id, "Hi"))).toBe(1);
    list.mockRestore();
    expect(getIssue(root, id)).toMatchObject({
      priority: "high",
      status: other.status,
    });
  });

  it("refuses loops of parents and of blockers", () => {
    const [a, b, c] = [add("A"), add("B"), add("C")].map(({ id }) => id);
    updateIssue(root, db, b, { parent: a, blockedBy: [a] });
    updateIssue(root, db, c, { parent: b, blockedBy: [b] });
    expect(() => updateIssue(root, db, a, { parent: c })).toThrow("part of it");
    expect(() => updateIssue(root, db, a, { parent: a })).toThrow("part of it");
    expect(() => updateIssue(root, db, a, { blockedBy: [c] })).toThrow(
      "waits for it",
    );
    expect(getIssue(root, a).blockedBy).toBeUndefined();
  });

  it("changes other blockers of an issue that is in a loop", () => {
    const [a, b, c, d] = ["A", "B", "C", "D"].map((title) => add(title).id);
    updateIssue(root, db, b, { blockedBy: [a] });
    // Two computers added a blocker each, and a sync joined them.
    updateIssue(root, db, a, { blockedBy: [c] });
    const file = path.join(root, getIssue(root, a).path);
    fs.writeFileSync(file, source(a).replace(`- ${c}`, `- ${b}\n  - ${c}`));
    indexVault(db, root);
    expect(getIssue(root, a).blockedBy).toEqual([b, c]);
    updateIssue(root, db, a, { blockedBy: [b] });
    updateIssue(root, db, a, { blockedBy: [b, d] });
    expect(getIssue(root, a).blockedBy).toEqual([b, d]);
    updateIssue(root, db, a, { blockedBy: [d] });
    expect(() => updateIssue(root, db, a, { blockedBy: [b, d] })).toThrow(
      "waits for it",
    );
  });

  it("keeps a blocker that is gone", () => {
    const [a, b] = [add("A"), add("B")];
    updateIssue(root, db, b.id, { blockedBy: [a.id] });
    const file = path.join(root, getIssue(root, b.id).path);
    fs.writeFileSync(
      file,
      fs.readFileSync(file, "utf8").replace(`- ${a.id}`, "- GONE-1"),
    );
    updateIssue(root, db, b.id, { blockedBy: ["GONE-1"], title: "B two" });
    expect(getIssue(root, b.id).blockedBy).toEqual(["GONE-1"]);
  });
});

describe("repeating issues", () => {
  const monthly = () =>
    add("Send the newsletter", {
      due: "2026-12-31",
      planned: "2026-12-29",
      repeat: "every month on the last day",
      labels: ["mail"],
      estimate: 30,
      body: "- [x] Choose stories\n- [ ] Send\n\n```\n- [x] code\n```",
    });

  it("adds the next issue once", () => {
    const issue = monthly();
    const done = updateIssue(root, db, issue.id, { status: "done" });
    expect(done.next).toMatchObject({ due: "2027-01-31" });
    const next = getIssue(root, done.next?.id ?? "");
    expect(next).toMatchObject({
      title: "Send the newsletter",
      status: "todo",
      due: "2027-01-31",
      planned: "2027-01-29",
      repeat: "every month on the last day",
      labels: ["mail"],
      estimate: 30,
    });
    expect(next.body).toContain("- [ ] Choose stories");
    expect(next.body).toContain("```\n- [x] code\n```");
    expect(getIssue(root, issue.id).repeat).toBeUndefined();
    updateIssue(root, db, issue.id, { status: "todo" });
    updateIssue(root, db, issue.id, { status: "done" });
    expect(listIssues(db)).toHaveLength(2);
  });

  it("adds it after a move on the board, with the same id prefix", () => {
    const issue = createIssue(
      root,
      db,
      { title: "Water", repeat: "every 3 days when done" },
      "GRD",
    );
    const { next } = moveIssue(root, db, issue.id, { status: "done" });
    expect(next).toMatchObject({ id: "GRD-2", due: "2026-12-31" });
  });

  it("knows a finished column of a project", () => {
    const project = createProject(root, db, { name: "Site" });
    updateProject(root, db, project.id, {
      workflow: [
        ...project.workflow,
        { id: "site--live", label: "Live", category: "completed" },
      ],
    });
    const issue = add("Publish", { project: project.id, repeat: "every week" });
    expect(
      updateIssue(root, db, issue.id, { status: "site--live" }).next,
    ).toBeDefined();
  });

  describe("changes of a column", () => {
    const setUp = () => {
      const { id, workflow } = createProject(root, db, { name: "Site" });
      const proof = { id: "site--proof", label: "Proof", category: "started" };
      const own = [...workflow, proof] as typeof workflow;
      updateProject(root, db, id, { workflow: own });
      const place = { project: id, status: proof.id };
      const weekly = add("Publish", { ...place, repeat: "every week" });
      const asked = add("Check", place);
      claimIssue(root, db, asked.id, "Robot");
      // Taking an issue moves it on, so it goes back to its column.
      updateIssue(root, db, asked.id, { status: proof.id });
      handToUser(root, db, asked.id, {
        kind: "question",
        text: "Which?",
        by: "Robot",
      });
      return { id, workflow, own, weekly, asked };
    };
    const isOver = ({ weekly, asked }: ReturnType<typeof setUp>) => {
      expect(getIssue(root, weekly.id).repeat).toBeUndefined();
      expect(getIssue(root, asked.id)).not.toHaveProperty("claimedBy");
      expect(getIssue(root, asked.id)).not.toHaveProperty("waiting");
      const next = listIssues(db).filter(({ title }) => title === "Publish");
      expect(next).toHaveLength(2);
      expect(next.find(({ id }) => id !== weekly.id)).toMatchObject({
        status: "todo",
        repeat: "every week",
      });
    };

    it("finishes the issues of an archived column", () => {
      const all = setUp();
      const project = updateProjectWorkflow(root, db, all.id, {
        workflow: all.workflow,
        archivedStatusId: "site--proof",
        fallbackStatusId: "done",
      });
      expect(getIssue(root, all.weekly.id).status).toBe("done");
      isOver(all);
      expect(project.counts.done).toBe(2);
    });

    it("finishes the issues of a column that now means done", () => {
      const all = setUp();
      updateProjectWorkflow(root, db, all.id, {
        workflow: all.own.map((column) =>
          column.id === "site--proof"
            ? { ...column, category: "completed" }
            : column,
        ),
      });
      expect(getIssue(root, all.weekly.id).status).toBe("site--proof");
      isOver(all);
    });

    it.each(["archived", "changed"])(
      "goes on with canceled repeats when their column is %s to done",
      (kind) => {
        const { id, workflow } = createProject(root, db, { name: "Site" });
        const wont = { id: "site--wont", label: "Won’t", category: "canceled" };
        const own = [...workflow, wont] as typeof workflow;
        updateProject(root, db, id, { workflow: own });
        const weekly = add("Weekly", { project: id, repeat: "every week" });
        const over = add("Over", { project: id });
        updateIssue(root, db, weekly.id, { status: wont.id });
        updateIssue(root, db, over.id, { status: wont.id });
        updateProjectWorkflow(
          root,
          db,
          id,
          kind === "archived"
            ? {
                workflow,
                archivedStatusId: wont.id,
                fallbackStatusId: "done",
              }
            : {
                workflow: own.map((column) =>
                  column.id === wont.id
                    ? { ...column, category: "completed" }
                    : column,
                ),
              },
        );
        expect(getIssue(root, weekly.id).repeat).toBeUndefined();
        expect(
          listIssues(db)
            .filter(({ status }) => status === "todo")
            .map(({ title, repeat }) => [title, repeat]),
        ).toEqual([["Weekly", "every week"]]);
      },
    );

    it("takes everything back after an error", () => {
      const all = setUp();
      const before = listIssues(db);
      const file = path.basename(getIssue(root, all.asked.id).path);
      const { linkSync, renameSync } = fs;
      for (const [name, original] of [
        ["renameSync", renameSync],
        ["linkSync", linkSync],
      ] as const)
        vi.spyOn(fs, name).mockImplementation(((from: string, to: string) => {
          if (to.endsWith(file)) throw new Error("Disk full");
          return original(from, to);
        }) as never);
      expect(() =>
        updateProjectWorkflow(root, db, all.id, {
          workflow: all.workflow,
          archivedStatusId: "site--proof",
          fallbackStatusId: "done",
        }),
      ).toThrow("Disk full");
      vi.restoreAllMocks();
      expect(listIssues(db).map(({ id, status }) => [id, status])).toEqual(
        before.map(({ id, status }) => [id, status]),
      );
      expect(getIssue(root, all.weekly.id).repeat).toBe("every week");
      expect(
        listProjects(db)[0].workflow.some(({ id }) => id === "site--proof"),
      ).toBe(true);
    });
  });

  it.each([
    ["2026-12-01", "2026-12-28", "2026-12-29", "2026-12-29"],
    ["2026-12-31", "2026-12-28", "2027-01-07", "2027-01-04"],
  ])(
    "plans the next one of %s, planned %s, before it is due",
    (due, planned, nextDue, nextPlanned) => {
      const issue = add("Report", { due, planned, repeat: "every week" });
      expect(updateIssue(root, db, issue.id, { status: "done" }).next).toEqual(
        expect.objectContaining({ due: nextDue, planned: nextPlanned }),
      );
    },
  );

  it("adds the next one in a column that the project shows", () => {
    const { id, workflow } = createProject(root, db, { name: "Site" });
    updateProject(root, db, id, {
      workflow: [
        ...workflow.map((column) =>
          column.id === "todo" ? { ...column, hidden: true } : column,
        ),
        { id: "site--week", label: "This week", category: "unstarted" },
      ],
    });
    for (const finish of [updateIssue, moveIssue]) {
      const place = { project: id, status: "site--week" };
      const issue = add("Report", { ...place, repeat: "every week" });
      const { next } = finish(root, db, issue.id, { status: "done" });
      expect(getIssue(root, next?.id ?? "").status).toBe("site--week");
    }
  });

  it.each([
    ["is archived", undefined],
    ["means done from now on", "completed" as const],
  ])(
    "adds the next one where it is open when the column %s",
    (_name, category) => {
      const { id, workflow } = createProject(root, db, { name: "Site" });
      const usual = workflow.map((column) =>
        column.id === "todo" ? { ...column, hidden: true } : column,
      );
      const week = { id: "site--week", label: "This week" };
      updateProject(root, db, id, {
        workflow: [...usual, { ...week, category: "unstarted" }],
      });
      const place = { project: id, status: week.id };
      const issue = add("Report", { ...place, repeat: "every week" });
      updateProjectWorkflow(
        root,
        db,
        id,
        category
          ? { workflow: [...usual, { ...week, category }] }
          : {
              workflow: usual,
              archivedStatusId: week.id,
              fallbackStatusId: "done",
            },
      );
      const next = listIssues(db).find((item) => item.id !== issue.id);
      expect(next).toMatchObject({ status: "todo", repeat: "every week" });
    },
  );

  it("keeps work of programs in columns that the project shows", () => {
    const { id, workflow } = createProject(root, db, { name: "Site" });
    updateProject(root, db, id, {
      workflow: [
        ...workflow.map((column) =>
          ["in_progress", "in_review", "done"].includes(column.id)
            ? { ...column, hidden: true }
            : column,
        ),
        { id: "site--doing", label: "Doing", category: "started" },
        { id: "site--live", label: "Live", category: "completed" },
      ],
    });
    const issue = add("Work", { project: id });
    const status = () => getIssue(root, issue.id).status;
    const handOver = () =>
      handToUser(root, db, issue.id, {
        kind: "review",
        text: "Ready",
        by: "Robot",
      });
    claimIssue(root, db, issue.id, "Robot");
    expect(status()).toBe("site--doing");
    handOver();
    expect(status()).toBe("site--doing");
    answerIssue(root, db, issue.id, "changes", "More");
    expect(status()).toBe("site--doing");
    handOver();
    answerIssue(root, db, issue.id, "approve");
    expect(status()).toBe("site--live");
  });

  it("adds nothing when the issue is canceled", () => {
    const issue = monthly();
    const canceled = updateIssue(root, db, issue.id, { status: "canceled" });
    expect(canceled.next).toBeUndefined();
    expect(canceled.repeat).toBeDefined();
  });

  it.each([updateIssue, moveIssue])(
    "goes on once when canceled work was done after all",
    (change) => {
      const issue = monthly();
      change(root, db, issue.id, { status: "canceled" });
      expect(change(root, db, issue.id, { status: "done" }).next).toBeDefined();
      expect(getIssue(root, issue.id).repeat).toBeUndefined();
      change(root, db, issue.id, { status: "canceled" });
      change(root, db, issue.id, { status: "done" });
      expect(listIssues(db)).toHaveLength(2);
    },
  );

  it("has its title once when text stands above it", () => {
    const issue = add("Water", { repeat: "every week" });
    const file = path.join(root, issue.path);
    fs.writeFileSync(
      file,
      source(issue.id).replace("# Water", "Intro\n\n# Water\n\n- [x] one"),
    );
    const { next } = updateIssue(root, db, issue.id, { status: "done" });
    expect(getIssue(root, next?.id ?? "").body?.trim()).toBe(
      "# Water\n\nIntro\n\n- [ ] one",
    );
  });

  it("takes the change back when the next issue can’t be saved", () => {
    const issue = monthly();
    for (const name of ["openSync", "writeFileSync", "linkSync"] as const) {
      const original = fs[name] as (...args: unknown[]) => unknown;
      vi.spyOn(fs, name).mockImplementation(((...args: unknown[]) => {
        if (args.some((arg) => String(arg).includes("ISSUE-2-")))
          throw new Error("Disk full");
        return original(...args);
      }) as never);
    }
    expect(() => updateIssue(root, db, issue.id, { status: "done" })).toThrow(
      "Disk full",
    );
    vi.restoreAllMocks();
    expect(getIssue(root, issue.id)).toMatchObject({
      status: "todo",
      repeat: "every month on the last day",
    });
    expect(readActivity(root, issue.id).map(({ field }) => field)).toEqual([
      "created",
    ]);
    expect(listIssues(db)).toHaveLength(1);
  });
});

describe("activity", () => {
  it("names who changed what", () => {
    const issue = add("Task");
    updateIssue(root, db, issue.id, { priority: "high" }, "Robot");
    updateIssue(root, db, issue.id, { due: "2026-12-31" });
    expect(readActivity(root, issue.id)).toMatchObject([
      { field: "created" },
      { field: "priority", from: "none", to: "high", by: "Robot" },
      { field: "due", to: "2026-12-31" },
    ]);
  });

  it("never stops a change, and leaves out damaged lines", () => {
    const issue = add("Task");
    const file = path.join(root, `.copper/tasks/activity/${issue.id}.jsonl`);
    fs.appendFileSync(file, "{broken\n");
    expect(readActivity(root, issue.id)).toHaveLength(1);
    fs.rmSync(file);
    fs.mkdirSync(file);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(updateIssue(root, db, issue.id, { priority: "low" }).priority).toBe(
      "low",
    );
  });
});

describe("claims and answers", () => {
  it("gives an issue to one program", () => {
    const { id } = add("Task");
    expect(claimIssue(root, db, id, "One")).toMatchObject({
      claimedBy: "One",
      status: "in_progress",
    });
    expect(() => claimIssue(root, db, id, "Two")).toThrow("claimed by One");
    expect(() => claimIssue(root, db, id, "One")).toThrow("claimed by One");
    expect(() => releaseIssue(root, db, id, "Two")).toThrow("claimed by One");
    expect(releaseIssue(root, db, id).claimedBy).toBeUndefined();
    expect(claimIssue(root, db, id, "Two").claimedBy).toBe("Two");
  });

  it("refuses finished work and frees it at the end", () => {
    const { id } = add("Task");
    claimIssue(root, db, id, "One");
    expect(
      updateIssue(root, db, id, { status: "done" }).claimedBy,
    ).toBeUndefined();
    expect(() => claimIssue(root, db, id, "One")).toThrow("is finished");
  });

  it("turns an answer into a comment and gives the issue back", () => {
    const { id } = add("Task");
    claimIssue(root, db, id, "One");
    handToUser(root, db, id, {
      kind: "question",
      text: "Which photo?",
      options: ["Coast", "Harbor", "Coast"],
      by: "One",
    });
    expect(listIssues(db)[0].waiting).toMatchObject({
      text: "Which photo?",
      options: ["Coast", "Harbor"],
    });
    expect(() => answerIssue(root, db, id, "approve")).toThrow("does not fit");
    expect(() => answerIssue(root, db, id, "answer", " ")).toThrow("answer");
    const answered = answerIssue(root, db, id, "answer", "Coast");
    expect(answered.waiting).toBeUndefined();
    expect(answered.claimedBy).toBe("One");
    expect(answered.comments?.[0].body).toBe("> Which photo?\n\nCoast");
    expect(() => answerIssue(root, db, id, "answer", "x")).toThrow("no longer");
  });

  it("approves work or sends it back", () => {
    const { id } = add("Task");
    const hand = () =>
      handToUser(root, db, id, { kind: "review", text: "Ready", by: "One" });
    claimIssue(root, db, id, "One");
    expect(hand()).toMatchObject({ status: "in_review" });
    expect(getIssue(root, id).claimedBy).toBeUndefined();
    expect(() => claimIssue(root, db, id, "Two")).toThrow(
      "waits for an answer",
    );
    expect(() => answerIssue(root, db, id, "changes")).toThrow("should change");
    expect(answerIssue(root, db, id, "changes", "Shorter")).toMatchObject({
      status: "in_progress",
    });
    hand();
    const approved = answerIssue(root, db, id, "approve");
    expect(approved.status).toBe("done");
    expect(approved.waiting).toBeUndefined();
  });
});

describe("project review", () => {
  it("saves the interval and the day", () => {
    const { id } = createProject(root, db, { name: "Site" });
    updateProject(root, db, id, {
      review: "every 2 weeks",
      reviewed: "2026-12-28",
    });
    expect(listProjects(db)[0]).toMatchObject({
      review: "every 2 weeks",
      reviewed: "2026-12-28",
    });
    expect(() => updateProject(root, db, id, { review: "sometimes" })).toThrow(
      "interval",
    );
    updateProject(root, db, id, { review: null });
    expect(listProjects(db)[0].review).toBeUndefined();
  });
});

describe("repeating to-dos", () => {
  const raw =
    "- [ ] Water the plants [due:: 2026-12-28] [repeat:: every week] ^abc";
  const next =
    "- [ ] Water the plants [due:: 2027-01-04] [repeat:: every week]";
  const done = "- [x] Water the plants [due:: 2026-12-28] ^abc";
  const file = () => path.join(root, "Garden.md");
  const place = { path: "Garden.md", line: 2, raw };

  it("adds the next one above and can take it back", () => {
    fs.writeFileSync(file(), `# Garden\r\n${raw}\r\nEnd\r\n`);
    changeNoteTodo(root, place, { done: true });
    expect(fs.readFileSync(file(), "utf8")).toBe(
      `# Garden\r\n${next}\r\n${done}\r\nEnd\r\n`,
    );
    changeNoteTodo(root, { ...place, raw: done }, { undo: { raw, next } });
    expect(fs.readFileSync(file(), "utf8")).toBe(
      `# Garden\r\n${raw}\r\nEnd\r\n`,
    );
  });

  it("only finishes a to-do with a rule that Copper does not know", () => {
    const odd = "- [ ] Rest [repeat:: at full moon]";
    fs.writeFileSync(file(), odd);
    changeNoteTodo(root, { ...place, line: 1, raw: odd }, { done: true });
    expect(fs.readFileSync(file(), "utf8")).toBe(
      "- [x] Rest [repeat:: at full moon]",
    );
  });
});

describe("what other programs and people can do meanwhile", () => {
  const remove = (id: string) => {
    const { path: relative } = getIssue(root, id);
    fs.rmSync(path.join(root, relative));
    removeIndexedPath(db, relative);
  };

  it.each(["update", "move"])(
    "adds one next issue when two %s it to done",
    (how) => {
      const { id } = add("Water", { repeat: "every week" });
      race.run = () => void updateIssue(root, db, id, { status: "done" });
      (how === "move" ? moveIssue : updateIssue)(root, db, id, {
        status: "done",
      });
      expect(race.run).toBeUndefined();
      expect(listIssues(db)).toHaveLength(2);
    },
  );

  it("finishes a repeat whose parent is gone or whose estimate is not valid", () => {
    const top = add("Top");
    const child = add("Child", {
      parent: top.id,
      repeat: "every week",
      estimate: 60,
    });
    remove(top.id);
    const file = path.join(root, getIssue(root, child.id).path);
    fs.writeFileSync(
      file,
      fs.readFileSync(file, "utf8").replace("estimate: 60", "estimate: 2400"),
    );
    const { next } = updateIssue(root, db, child.id, { status: "done" });
    expect(getIssue(root, child.id).status).toBe("done");
    const after = getIssue(root, next?.id ?? "");
    expect(after.parent).toBeUndefined();
    expect(after.estimate).toBeUndefined();
  });

  it("adds no next issue when the repeat goes away with the same change", () => {
    const { id } = add("Once", { repeat: "every week" });
    updateIssue(root, db, id, { status: "done", repeat: null });
    expect(listIssues(db)).toHaveLength(1);
  });

  it("never gives the id of a deleted issue to a new one", () => {
    const waiter = add("Waiter");
    const old = add("Old");
    updateIssue(root, db, waiter.id, { blockedBy: [old.id] });
    remove(old.id);
    const activity = path.join(root, ".copper/tasks/activity");
    expect(add("New").id).toBe("ISSUE-3");
    // The link alone is enough.
    remove("ISSUE-3");
    fs.rmSync(activity, { recursive: true });
    expect(add("Newer").id).toBe("ISSUE-3");
    expect(getIssue(root, waiter.id).blockedBy).toEqual([old.id]);
  });

  it("brings the question and the claim back with an undo", () => {
    const { id, rank } = add("Ask");
    claimIssue(root, db, id, "Robot");
    handToUser(root, db, id, { kind: "question", text: "Which?", by: "Robot" });
    moveIssue(root, db, id, { status: "canceled" });
    expect(getIssue(root, id).waiting).toBeUndefined();
    updateIssue(root, db, id, { status: "in_progress", rank, undo: true });
    expect(getIssue(root, id)).toMatchObject({
      status: "in_progress",
      claimedBy: "Robot",
      waiting: { text: "Which?" },
    });
  });

  it("leaves canceled work free when only the change to done is undone", () => {
    const { id } = add("Ask");
    claimIssue(root, db, id, "Robot");
    updateIssue(root, db, id, { status: "canceled" });
    updateIssue(root, db, id, { status: "done" });
    updateIssue(root, db, id, { status: "canceled", undo: true });
    expect(getIssue(root, id)).not.toHaveProperty("claimedBy");
    // The change to canceled can still be taken back.
    updateIssue(root, db, id, { status: "todo", undo: true });
    expect(getIssue(root, id).claimedBy).toBe("Robot");
  });
});
