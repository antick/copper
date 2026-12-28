import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseHabits } from "../../shared/habits";
import { LOCKS_FILE } from "../../shared/locks";
import {
  addToReview,
  answerReview,
  NO_REVIEW,
  type ReviewData,
} from "../../shared/note-review";
import { vaultFileText } from "../../shared/vault-file";
import { atomicWrite } from "./atomic-write";
import { importAttachment, savePastedImage } from "./files/attachments";
import { updateProperties } from "./files/properties";
import {
  archiveFile,
  convertToUtf8,
  createFile,
  createFolder,
  duplicateFile,
  moveToVaultTrash,
  readFile,
  renamePath,
  restoreFile,
  saveFile,
  trashPath,
} from "./files/service";
import { publishGitVault } from "./git";
import { gitSetup, makeLinkedClones } from "./git/git-fixture";
import { mergeData } from "./git/merge-data";
import { indexVault } from "./index/indexer";
import { createCompanionNote, importPdf } from "./library/library";
import { saveWebClip } from "./library/web-clip";
import {
  assertMovable,
  assertUnlocked,
  isLocked,
  readLocks,
  setLock,
} from "./locks";
import { linkMentions } from "./mentions";
import { noteRecords } from "./note-records";
import { changeNoteTodo, todoToIssue } from "./note-todos";
import { startRecording } from "./recordings";
import { previewRename, renameWithLinks, undoRename } from "./rename";
import { renameProperty } from "./rename-property";
import { followReview, reviewFile } from "./review";
import { readDocument, saveDocument } from "./standalone";
import { readActivity } from "./tasks/activity";
import { listIssues } from "./tasks/service";
import { migrateTaskStorage } from "./tasks/storage";
import { undoEdits } from "./undo-edits";
import { trashUnusedImages } from "./unused-images";
import { renameTag } from "./vault-tags";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

let dir: string;
let root: string;
let db: string;
beforeEach(() => {
  dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "copper-locks-")),
  );
  root = path.join(dir, "vault");
  db = path.join(dir, "index.db");
  fs.mkdirSync(root);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function put(name: string, contents: string | Buffer = "text\n") {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}
const read = (name: string) => fs.readFileSync(path.join(root, name), "utf8");
const has = (name: string) => fs.existsSync(path.join(root, name));
/** Every file of the Vault with its bytes, to prove that nothing changed. */
const everything = () =>
  Object.fromEntries(
    (fs.readdirSync(root, { recursive: true }) as string[])
      .filter((name) => fs.statSync(path.join(root, name)).isFile())
      .sort()
      .map((name) => [name, fs.readFileSync(path.join(root, name), "base64")]),
  );
const LOCKED = expect.objectContaining({ code: "locked" });
const trash = async (absolute: string) => {
  fs.rmSync(absolute, { recursive: true });
};

describe("the list of locks", () => {
  it("adds and removes a lock, and leaves no empty file behind", () => {
    put("a.md");
    expect(setLock(root, "a.md", true)).toEqual(["a.md"]);
    expect(setLock(root, "a.md", true)).toEqual(["a.md"]);
    expect(JSON.parse(read(LOCKS_FILE))).toEqual({ locked: ["a.md"] });
    expect(() => saveFile(root, "a.md", "new")).toThrow(
      "“a.md” is locked. Unlock it first.",
    );
    expect(setLock(root, "a.md", false)).toEqual([]);
    expect(has(LOCKS_FILE)).toBe(false);
    saveFile(root, "a.md", "new");
    expect(read("a.md")).toBe("new");
  });

  it("refuses the Vault, Copper's own data, hidden and missing files", () => {
    put(".copper/tasks/issues/A-1.md");
    put(".hidden/a.md");
    for (const wrong of [
      "",
      "a/..",
      ".copper",
      ".copper/tasks",
      ".hidden/a.md",
      "gone.md",
      "../vault",
    ])
      expect(() => setLock(root, wrong, true), wrong).toThrow();
    expect(has(LOCKS_FILE)).toBe(false);
  });

  it.runIf(process.platform !== "win32")(
    "does not lock a folder that holds Copper's data behind a link",
    () => {
      fs.mkdirSync(path.join(root, "Data/copper"), { recursive: true });
      fs.symlinkSync(
        path.join(root, "Data/copper"),
        path.join(root, ".copper"),
      );
      expect(() => setLock(root, "Data", true)).toThrow(/own data/);
    },
  );

  it("keeps Copper's own data open, also when the list names it", () => {
    put(LOCKS_FILE, JSON.stringify({ locked: [".copper", "", "a.md"] }));
    expect(readLocks(root)).toEqual(["a.md"]);
    createFile(root, ".copper/journal/x.md", "x");
    expect(has(".copper/journal/x.md")).toBe(true);
  });

  it.each(["{", "[]", '{"locked":"a.md"}', '{"locked":[1]}'])(
    "stops every change while the list is damaged: %s",
    (source) => {
      put("a.md");
      put(LOCKS_FILE, source);
      expect(() => saveFile(root, "a.md", "new")).toThrow(/damaged/);
      expect(() => setLock(root, "a.md", true)).toThrow(/damaged/);
      expect(isLocked(root, "a.md")).toBe(true);
      expect(read(LOCKS_FILE)).toBe(source);
      expect(read("a.md")).toBe("text\n");
    },
  );
});

describe("other names of a locked item", () => {
  it("knows other letter case, other Unicode forms and paths with ..", () => {
    put("Café/Plan.md");
    setLock(root, "Café/Plan.md", true);
    for (const name of [
      "Café/plan.MD",
      "cafe\u0301/Plan.md",
      "Other/../Café/Plan.md",
      "Café//./Plan.md",
      "Café\\Plan.md",
    ])
      expect(isLocked(root, name), name).toBe(true);
    expect(isLocked(root, "Café/Plan.md.md")).toBe(false);
    expect(isLocked(root, "Café/Planning.md")).toBe(false);
    expect(setLock(root, "cafe\u0301/PLAN.md", false)).toEqual([]);
  });

  it.runIf(process.platform !== "win32")(
    "follows links to a locked folder, and a lock on a link",
    async () => {
      put("Real/a.md");
      put("Free/b.md");
      fs.symlinkSync(path.join(root, "Real"), path.join(root, "Link"));
      fs.symlinkSync(path.join(root, "Real/a.md"), path.join(root, "one.md"));
      fs.symlinkSync(path.join(root, "Free"), path.join(root, "Door"));
      setLock(root, "Real", true);
      setLock(root, "Door", true);
      const before = everything();
      expect(() => saveFile(root, "Link/a.md", "x")).toThrow(LOCKED);
      expect(() => saveFile(root, "one.md", "x")).toThrow(LOCKED);
      expect(() => createFile(root, "Link/new/c.md", "x")).toThrow(LOCKED);
      expect(() => renamePath(root, "Link", "Other")).toThrow(LOCKED);
      await expect(trashPath(root, "Link", trash)).rejects.toEqual(LOCKED);
      expect(() => saveFile(root, "Free/b.md", "x")).toThrow(LOCKED);
      expect(everything()).toEqual(before);
      expect(setLock(root, "Free", false)).toEqual(["Real"]);
      saveFile(root, "Free/b.md", "x");
    },
  );

  it.runIf(process.platform !== "win32")(
    "knows a file by its number on the disk",
    () => {
      put("a.md");
      fs.linkSync(path.join(root, "a.md"), path.join(root, "twin.md"));
      setLock(root, "a.md", true);
      expect(() => saveFile(root, "twin.md", "x")).toThrow(LOCKED);
    },
  );

  it("obeys the locks of a Vault around this one", () => {
    put("Inner/.copper/keep");
    put("Inner/a.md");
    setLock(root, "Inner", true);
    expect(() => saveFile(path.join(root, "Inner"), "a.md", "x")).toThrow(
      LOCKED,
    );
  });
});

describe("a locked file", () => {
  beforeEach(() => {
    put(
      "L/a.md",
      "---\nstatus: open\ntags: [old]\n---\n- [ ] call\nSee [[b]] Beta\n",
    );
    put("L/p.png", PNG);
    put("L/x.pdf", "%PDF-1.4\n%%EOF");
    put("Beta.md", "x\n");
    setLock(root, "L", true);
  });

  it("stays as it is whatever tries to write, move or delete it", async () => {
    const before = everything();
    const note = path.join(root, "L/a.md");
    const outside = path.join(dir, "new.pdf");
    fs.writeFileSync(outside, "%PDF-1.4\n%%EOF");
    const recording = Buffer.concat([
      Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
      Buffer.alloc(20),
    ]).toString("base64");
    const { hash } = readFile(root, "L/a.md")[1];
    const document = readDocument(note);
    const place = { path: "L/a.md", line: 5, raw: "- [ ] call" };
    const tries: Record<string, () => unknown> = {
      atomicWrite: () => atomicWrite(note, "x"),
      saveFile: () => saveFile(root, "L/a.md", "x"),
      convertToUtf8: () => convertToUtf8(root, "L/a.md", "windows-1252", hash),
      createFile: () => createFile(root, "L/new.md", "x"),
      createFolder: () => createFolder(root, "L/New"),
      duplicateFile: () => duplicateFile(root, "L/a.md"),
      moveOut: () => renamePath(root, "L/a.md", "a.md"),
      moveIn: () => renamePath(root, "Beta.md", "L/b.md"),
      renameFolder: () => renamePath(root, "L", "M"),
      archiveFile: () => archiveFile(root, "L/a.md"),
      trashPath: () => trashPath(root, "L/a.md", trash),
      vaultTrash: () => moveToVaultTrash(root, note),
      updateProperties: () =>
        updateProperties(root, "L/a.md", { status: "done" }),
      changeNoteTodo: () => changeNoteTodo(root, place, { done: true }),
      importAttachment: () => importAttachment(root, "L/files", outside),
      savePastedImage: () =>
        savePastedImage(root, "L/files", "x.png", PNG.toString("base64")),
      startRecording: () => startRecording("v", root, "L", "R", recording),
      importPdf: () => importPdf(root, "L", outside, "2026-12-27"),
      companionNote: () => createCompanionNote(root, "L/x.pdf", "2026-12-27"),
      saveWebClip: () =>
        saveWebClip(root, {
          title: "Page",
          folder: "L",
          attachmentFolder: "attachments",
          contents: "x",
          pictures: [],
        }),
      saveDocument: () => saveDocument(note, document.hash, "x"),
    };
    for (const [name, run] of Object.entries(tries))
      await expect((async () => run())(), name).rejects.toEqual(LOCKED);
    expect(everything()).toEqual(before);
    // It can still be read.
    expect(readFile(root, "L/a.md")[0]).toContain("call");
  });

  it("goes on to the next free name beside a locked file", () => {
    put("a.md");
    put("a copy.md");
    put("p.pdf");
    put("p.md", "mine");
    setLock(root, "a copy.md", true);
    setLock(root, "p.md", true);
    expect(duplicateFile(root, "a.md")).toBe("a copy 2.md");
    expect(createCompanionNote(root, "p.pdf", "2026-12-28").notePath).toBe(
      "p-2.md",
    );
    expect(read("p.md")).toBe("mine");
  });

  it("does not get a note back from Archive", () => {
    put("Archive/L/old.md");
    expect(() => restoreFile(root, "Archive/L/old.md")).toThrow(LOCKED);
    expect(has("Archive/L/old.md")).toBe(true);
  });

  it("leaves no issue behind when its to-do can't change", () => {
    indexVault(db, root);
    expect(() =>
      todoToIssue(root, db, { path: "L/a.md", line: 5, raw: "- [ ] call" }),
    ).toThrow(LOCKED);
    expect(listIssues(db)).toEqual([]);
  });

  it("is named by a change of many notes", async () => {
    put("c.md", "---\nstatus: open\ntags: [old]\n---\nBeta\n");
    put("z.png", PNG);
    indexVault(db, root);
    const before = read("L/a.md");
    expect(renameTag(root, db, "old", "new")).toMatchObject({
      changed: ["c.md"],
      failed: [],
      locked: ["L/a.md"],
    });
    const renamed = renameProperty(root, db, "status", "state");
    expect(renamed).toMatchObject({
      changed: ["c.md"],
      failed: [],
      locked: ["L/a.md"],
    });
    setLock(root, "c.md", true);
    expect(undoEdits(root, renamed.undo ?? "")).toEqual({
      changed: [],
      failed: [],
      locked: ["c.md"],
    });
    expect(linkMentions(root, db, "Beta.md", ["L/a.md"])).toEqual({
      linked: [],
      failed: 0,
      locked: ["L/a.md"],
    });
    expect(await trashUnusedImages(root, ["L/p.png", "z.png"], trash)).toEqual({
      trashed: ["z.png"],
      kept: [],
      locked: ["L/p.png"],
    });
    expect(read("L/a.md")).toBe(before);
  });
});

describe("a rename beside a locked note", () => {
  beforeEach(() => {
    put("locked.md", "See [[b]]\n");
    put("open.md", "See [[b]]\n");
    put(
      "board.canvas",
      JSON.stringify({
        nodes: [
          {
            id: "1",
            type: "file",
            file: "b.md",
            x: 0,
            y: 0,
            width: 9,
            height: 9,
          },
        ],
        edges: [],
      }),
    );
    put("b.md");
    setLock(root, "locked.md", true);
    setLock(root, "board.canvas", true);
    indexVault(db, root);
  });

  it("leaves the locked note and names it in the review and the result", () => {
    const review = previewRename(root, db, "b.md", "c.md");
    expect(review.updated).toEqual(["open.md"]);
    expect(review.locked.sort()).toEqual(["board.canvas", "locked.md"]);
    const board = read("board.canvas");
    const result = renameWithLinks(root, db, "b.md", "c.md", review.review);
    expect(result).toMatchObject({ updated: ["open.md"], failed: 0 });
    expect(result.locked.sort()).toEqual(["board.canvas", "locked.md"]);
    expect(read("locked.md")).toBe("See [[b]]\n");
    expect(read("board.canvas")).toBe(board);
    expect(read("open.md")).toBe("See [[c]]\n");
    // A lock that comes after the rename also holds against its undo.
    setLock(root, "c.md", true);
    expect(() =>
      undoRename(root, db, "c.md", "b.md", result.undo ?? ""),
    ).toThrow(LOCKED);
    setLock(root, "c.md", false);
    setLock(root, "open.md", true);
    expect(
      undoRename(root, db, "c.md", "b.md", result.undo ?? ""),
    ).toMatchObject({ path: "b.md", updated: [], locked: ["open.md"] });
  });

  it("asks for a new review when a note was locked meanwhile", () => {
    const { review } = previewRename(root, db, "b.md", "c.md");
    setLock(root, "open.md", true);
    expect(() => renameWithLinks(root, db, "b.md", "c.md", review)).toThrow(
      /Review/,
    );
    expect(has("b.md")).toBe(true);
  });

  it("refuses at the review when the item itself is locked", () => {
    expect(() => previewRename(root, db, "locked.md", "c.md")).toThrow(LOCKED);
  });
});

describe("a folder with a locked note inside", () => {
  it("can't be moved, renamed or deleted, and names the note", async () => {
    put("Work/Deep/a.md");
    put("Work/b.md");
    setLock(root, "Work/Deep/a.md", true);
    const message = /“Work” holds “Work\/Deep\/a.md”, which is locked/;
    expect(() => renamePath(root, "Work", "Job")).toThrow(message);
    await expect(trashPath(root, "Work", trash)).rejects.toThrow(message);
    expect(() => moveToVaultTrash(root, path.join(root, "Work"))).toThrow(
      message,
    );
    // The rest of the folder is free.
    renamePath(root, "Work/b.md", "Work/c.md");
    createFile(root, "Work/Deep/new.md", "x");
    expect(() => assertMovable(path.join(root, "Work/Deep"))).toThrow(LOCKED);
    expect(() => assertUnlocked(path.join(root, "Work/Deep"))).not.toThrow();
  });

  it("holds a Vault inside it that has a locked note", () => {
    const inner = path.join(root, "Outer/Inner");
    fs.mkdirSync(inner, { recursive: true });
    fs.writeFileSync(path.join(inner, "a.md"), "x");
    setLock(inner, "a.md", true);
    for (const folder of ["Outer", "Outer/Inner"])
      expect(() => assertMovable(path.join(root, folder)), folder).toThrow(
        "a.md”, which is locked",
      );
    setLock(inner, "a.md", false);
    expect(() => assertMovable(path.join(root, "Outer"))).not.toThrow();
  });

  it("is free again when the locked note is gone", () => {
    put("Work/a.md");
    setLock(root, "Work/a.md", true);
    fs.rmSync(path.join(root, "Work/a.md"));
    expect(renamePath(root, "Work", "Job")).toBe("Job");
  });
});

it("opens a Vault with a locked task file from an older version", () => {
  const issue = "---\ntype: issue\nid: A-1\nstatus: todo\n---\n# One\n";
  put("Tasks/Issues/A-1.md", issue);
  put("Tasks/Issues/A-2.md", issue.replace("A-1", "A-2"));
  put("note.md", "[x](Tasks/Issues/A-2.md)\n");
  setLock(root, "Tasks/Issues/A-1.md", true);
  setLock(root, "note.md", true);
  expect(migrateTaskStorage(root).map(({ from }) => from)).toEqual([
    "Tasks/Issues/A-2.md",
  ]);
  expect(read("Tasks/Issues/A-1.md")).toBe(issue);
  expect(read("note.md")).toBe("[x](Tasks/Issues/A-2.md)\n");
});

describe("Git", () => {
  const push = (at: string, change: () => void) => {
    change();
    gitSetup(at, ["add", "-A"]);
    gitSetup(at, ["commit", "-m", "x"]);
    gitSetup(at, ["push"]);
  };

  it("does not bring in a change of a locked note", async () => {
    const { local, remote } = makeLinkedClones();
    try {
      setLock(local, "README.md", true);
      push(remote, () => {
        fs.writeFileSync(path.join(remote, "README.md"), "theirs\n");
      });
      expect(await publishGitVault(local)).toMatchObject({
        kind: "error",
        reason: "locked",
        changedPaths: ["README.md"],
      });
      const now = () => fs.readFileSync(path.join(local, "README.md"), "utf8");
      expect(now()).toBe("# Vault\n");
      setLock(local, "README.md", false);
      expect((await publishGitVault(local)).kind).not.toBe("error");
      expect(now()).toBe("theirs\n");
    } finally {
      fs.rmSync(path.dirname(local), { recursive: true, force: true });
    }
  });

  /** Two computers that change the same list, each before it sees the other. */
  const both = async (
    file: string,
    first: string,
    ours: (at: string) => void,
    theirs: (at: string) => void,
    check: (at: string) => void,
  ) => {
    const { local, remote } = makeLinkedClones();
    try {
      push(remote, () => {
        const at = path.join(remote, ".copper", file);
        fs.mkdirSync(path.dirname(at), { recursive: true });
        fs.writeFileSync(at, first);
        for (const name of ["a", "b", "c"])
          fs.writeFileSync(path.join(remote, `${name}.md`), `${name}\n`);
      });
      gitSetup(local, ["pull"]);
      push(remote, () => theirs(remote));
      ours(local);
      expect(await publishGitVault(local)).toMatchObject({
        kind: "pushed",
        siblingPaths: [],
      });
      check(local);
      gitSetup(remote, ["pull"]);
      check(remote);
    } finally {
      fs.rmSync(path.dirname(local), { recursive: true, force: true });
    }
  };

  it("joins the locks of two computers", () =>
    both(
      "locks.json",
      '{"locked":["a.md"]}\n',
      (at) => {
        setLock(at, "a.md", false);
        setLock(at, "b.md", true);
        // A note that both changed, and that the other one locks after it.
        fs.writeFileSync(path.join(at, "c.md"), "ours\n");
      },
      (at) => {
        fs.writeFileSync(path.join(at, "README.md"), "more\n");
        setLock(at, "c.md", true);
      },
      (at) => {
        expect(readLocks(at)).toEqual(["b.md", "c.md"]);
        expect(fs.readFileSync(path.join(at, "c.md"), "utf8")).toBe("ours\n");
      },
    ));

  it("joins the check-ins of two computers", () => {
    const habit = { id: "h", name: "Walk", rule: { kind: "daily" } };
    const text = (name: string, done: string[]) =>
      vaultFileText({ version: 1, habits: [{ ...habit, name, done }] });
    const write = (name: string, done: string[]) => (at: string) =>
      fs.writeFileSync(path.join(at, ".copper/habits.json"), text(name, done));
    return both(
      "habits.json",
      text("Walk", ["2026-12-01", "2026-12-02"]),
      write("Walk", ["2026-12-01", "2026-12-02", "2026-12-04"]),
      write("Long walk", ["2026-12-01", "2026-12-03"]),
      (at) =>
        expect(
          fs.readFileSync(path.join(at, ".copper/habits.json"), "utf8"),
        ).toBe(text("Long walk", ["2026-12-01", "2026-12-03", "2026-12-04"])),
    );
  });

  it("takes the first lock from another computer", async () => {
    const { local, remote } = makeLinkedClones();
    try {
      push(remote, () => {
        fs.writeFileSync(path.join(remote, "README.md"), "theirs\n");
        setLock(remote, "README.md", true);
        fs.mkdirSync(path.join(remote, "Inner"));
        fs.writeFileSync(path.join(remote, "Inner/a.md"), "a\n");
        setLock(path.join(remote, "Inner"), "a.md", true);
      });
      fs.writeFileSync(path.join(local, "mine.md"), "mine\n");
      expect(await publishGitVault(local)).toMatchObject({ kind: "pushed" });
      expect(readLocks(local)).toEqual(["README.md"]);
      expect(fs.readFileSync(path.join(local, "README.md"), "utf8")).toBe(
        "theirs\n",
      );
    } finally {
      fs.rmSync(path.dirname(local), { recursive: true, force: true });
    }
  });

  it("joins the locks of a Vault inside the Vault", () =>
    both(
      "../Inner/.copper/locks.json",
      '{"locked":["a.md"]}\n',
      (at) => {
        fs.writeFileSync(path.join(at, "Inner/x.md"), "x\n");
        setLock(path.join(at, "Inner"), "x.md", true);
      },
      (at) => {
        fs.writeFileSync(path.join(at, "Inner/y.md"), "y\n");
        setLock(path.join(at, "Inner"), "y.md", true);
      },
      (at) =>
        expect(readLocks(path.join(at, "Inner"))).toEqual([
          "a.md",
          "x.md",
          "y.md",
        ]),
    ));

  it("keeps a habit once when two computers move it", () => {
    const habit = (id: string) => ({
      id,
      name: id.repeat(3),
      rule: { kind: "daily" },
      done: ["2026-12-01", "2026-12-02", "2026-12-03"],
    });
    const text = (ids: string) =>
      vaultFileText({ version: 1, habits: [...ids].map(habit) });
    const write = (ids: string) => (at: string) =>
      fs.writeFileSync(path.join(at, ".copper/habits.json"), text(ids));
    return both(
      "habits.json",
      text("abcdefgh"),
      // Git sees no conflict in these.
      write("bcadefgh"),
      write("bcdefagh"),
      (at) => {
        const { habits } = parseHabits(
          fs.readFileSync(path.join(at, ".copper/habits.json"), "utf8"),
        );
        expect(habits.map(({ id }) => id).join("")).toBe("bcadefgh");
      },
    );
  });

  it("takes the order and each part of a habit from the side that changed it", () => {
    const habit = (id: string, more = {}) => ({
      id,
      name: id,
      rule: { kind: "daily" },
      done: [] as string[],
      ...more,
    });
    const merged = (...sides: object[][]) => {
      const [base, ours, theirs] = sides.map((habits) =>
        Buffer.from(vaultFileText({ version: 1, habits })),
      );
      return parseHabits(
        mergeData(".copper/habits.json", base, ours, theirs) ?? "",
      ).habits;
    };
    const [a, b, c] = ["a", "b", "c"].map((id) => habit(id));
    const checked = habit("a", { done: ["2026-12-01"] });
    expect(merged([a, b, c], [checked, b, c], [c, a, b])).toEqual([
      c,
      checked,
      b,
    ]);
    expect(
      merged([a, b, c], [c, a, b, habit("d")], [a, b, c]).map(({ id }) => id),
    ).toEqual(["c", "a", "b", "d"]);
    const renamed = habit("a", { name: "Walk" });
    const archived = habit("a", { archived: true });
    const both = [habit("a", { name: "Walk", archived: true })];
    expect(merged([a], [renamed], [archived])).toEqual(both);
    expect(merged([a], [archived], [renamed])).toEqual(both);
  });

  it("keeps a schedule that only one computer changed", () => {
    const old = {
      path: "a.md",
      due: "2027-03-01",
      days: 63,
      last: "2026-12-28",
    };
    const again = { path: "a.md", due: "2026-12-29", days: 1 };
    const text = (...notes: object[]) =>
      Buffer.from(vaultFileText({ version: 1, notes }));
    const other = { path: "b.md", due: "2027-01-01", days: 4 };
    for (const [ours, theirs] of [
      [text(again), text(old, other)],
      [text(old, other), text(again)],
    ])
      expect(
        JSON.parse(
          mergeData(".copper/review.json", text(old), ours, theirs) ?? "",
        ).notes,
      ).toEqual([again, other]);
  });

  it("joins the answer to a note that the other computer renamed", () => {
    const note = (at: string, more = {}) => ({
      path: at,
      due: "2026-12-28",
      days: 4,
      last: "2026-12-24",
      ...more,
    });
    const answered = { due: "2027-01-07", days: 10, last: "2026-12-28" };
    const text = (notes: object[]) =>
      Buffer.from(vaultFileText({ version: 1, notes }));
    const joined = (base: object[], ours: object[], theirs: object[]) =>
      JSON.parse(
        mergeData(
          ".copper/review.json",
          text(base),
          text(ours),
          text(theirs),
        ) ?? "",
      ).notes;
    const base = [note("a.md"), note("x.md", { days: 9 })];
    const renamed = [note("b.md"), note("x.md", { days: 9 })];
    const theirs = [note("a.md", answered), note("x.md", { days: 9 })];
    const both = [note("b.md", answered), note("x.md", { days: 9 })];
    expect(joined(base, renamed, theirs)).toEqual(both);
    expect(joined(base, theirs, renamed)).toEqual(both);
    // Notes of one folder can have the same days, but not the same names.
    expect(
      joined(
        [note("A/1.md"), note("A/2.md")],
        [note("B/1.md"), note("B/2.md")],
        [note("A/1.md"), note("A/2.md", answered)],
      ),
    ).toEqual([note("B/1.md"), note("B/2.md", answered)]);
    // Notes without an answer look alike, so only their file name counts.
    const fresh = (at: string) =>
      note(at, { due: "2026-12-29", days: 0, last: undefined });
    const reviewed = note("a.md", answered);
    expect(joined([fresh("a.md")], [fresh("b.md")], [])).toEqual([
      fresh("b.md"),
    ]);
    expect(joined([fresh("a.md")], [fresh("b.md")], [reviewed])).toEqual([
      reviewed,
      fresh("b.md"),
    ]);
    expect(joined([fresh("a.md")], [fresh("X/a.md")], [reviewed])).toEqual([
      note("X/a.md", answered),
    ]);
    // Without a sure match nothing is guessed.
    expect(
      joined(
        [note("a.md")],
        [note("b.md"), note("c.md")],
        [note("a.md", answered)],
      ),
    ).toEqual([note("a.md", answered), note("b.md"), note("c.md")]);
  });

  it.each(["first", "second"])(
    "joins the first answer to a note that the %s computer renamed",
    (renames) => {
      const fresh = { path: "a.md", due: "2026-12-28", days: 0 };
      const answer = { due: "2026-12-31", days: 3, last: "2026-12-28" };
      const text = (...notes: object[]) => vaultFileText({ version: 1, notes });
      const write = (at: string, contents: string) =>
        fs.writeFileSync(path.join(at, ".copper/review.json"), contents);
      const rename = (at: string) => {
        renamePath(at, "a.md", "New/b.md");
        write(at, text({ ...fresh, path: "New/b.md" }));
      };
      const review = (at: string) => {
        write(at, text({ ...fresh, ...answer }));
        fs.writeFileSync(path.join(at, "README.md"), "more\n");
      };
      return both(
        "review.json",
        text(fresh),
        renames === "first" ? rename : review,
        renames === "first" ? review : rename,
        (at) => {
          expect(
            JSON.parse(
              fs.readFileSync(path.join(at, ".copper/review.json"), "utf8"),
            ).notes,
          ).toEqual([{ ...answer, path: "New/b.md" }]);
          expect(fs.existsSync(path.join(at, "New/b.md"))).toBe(true);
        },
      );
    },
  );

  it.each([
    [
      "a note",
      "Work/a.md",
      (at: string) => renamePath(at, "Work/a.md", "Work/n.md"),
      ["Work/n.md"],
    ],
    [
      "a folder",
      "Work",
      (at: string) => renamePath(at, "Work", "Job"),
      ["Job"],
    ],
    [
      "each note of a folder that went to several places",
      "Work",
      (at: string) => {
        fs.mkdirSync(path.join(at, "Old"));
        renamePath(at, "Work/a.md", "Old/a.md");
        renamePath(at, "Work/b.md", "b2.md");
        fs.rmdirSync(path.join(at, "Work"));
      },
      ["Old/a.md", "b2.md"],
    ],
    [
      "only the notes that moved to a folder with others",
      "Work",
      (at: string) => {
        for (const name of ["a.md", "b.md"])
          renamePath(at, `Work/${name}`, `Full/${name}`);
        fs.rmdirSync(path.join(at, "Work"));
      },
      ["Full/a.md", "Full/b.md"],
    ],
    [
      "a folder in which work went on",
      "Work",
      (at: string) => {
        renamePath(at, "Work", "Job");
        fs.writeFileSync(path.join(at, "Job/a.md"), "All new\n");
        fs.writeFileSync(path.join(at, "Job/new.md"), "More\n");
      },
      ["Job"],
    ],
    [
      "a folder that one note left",
      "Work",
      (at: string) => renamePath(at, "Work/a.md", "a2.md"),
      ["Work"],
    ],
  ])(
    "keeps the lock of another computer on %s that this one renamed",
    async (_what, locked, rename, expected) => {
      const { local, remote } = makeLinkedClones();
      const text = (name: string) =>
        Array.from({ length: 9 }, (_, line) => `${name} ${line}\n`).join("");
      try {
        push(remote, () => {
          for (const name of ["Work/a.md", "Work/b.md", "Full/c.md"]) {
            fs.mkdirSync(path.dirname(path.join(remote, name)), {
              recursive: true,
            });
            fs.writeFileSync(path.join(remote, name), text(name));
          }
        });
        gitSetup(local, ["pull"]);
        push(remote, () => setLock(remote, locked, true));
        rename(local);
        expect(await publishGitVault(local)).toMatchObject({ kind: "pushed" });
        expect(readLocks(local)).toEqual(expected);
        gitSetup(remote, ["pull"]);
        expect(readLocks(remote)).toEqual(expected);
      } finally {
        fs.rmSync(path.dirname(local), { recursive: true, force: true });
      }
    },
  );

  describe.each([
    ["note", "Work/a.md", "Work/new.md", "Work/new.md"],
    ["folder", "Work", "Job", "Job/a.md"],
  ])("a %s that one computer renamed", (_what, from, to, expected) => {
    it.each([
      ["renamed first", true, false],
      ["renamed last", false, false],
      ["renamed first, with other answers", true, true],
      ["renamed last, with other answers", false, true],
    ])(
      "keeps the schedule that the other one added: %s",
      async (_when, first, answers) => {
        const { local, remote } = makeLinkedClones();
        const change = (at: string, next: (data: ReviewData) => ReviewData) => {
          const { data, revision } = reviewFile.read(at);
          reviewFile.write(
            at,
            vaultFileText(next(data ?? NO_REVIEW)),
            revision,
          );
        };
        const rename = (at: string) => {
          followReview(at, from, renamePath(at, from, to));
          if (answers)
            change(at, (data) =>
              answerReview(data, "c.md", "good", "2026-12-26"),
            );
        };
        const add = (at: string) =>
          change(at, (data) => addToReview(data, "Work/a.md", "2026-12-26"));
        try {
          push(remote, () => {
            fs.mkdirSync(path.join(remote, "Work"));
            for (const name of ["Work/a.md", "Work/b.md", "c.md"])
              fs.writeFileSync(
                path.join(remote, name),
                `${name} text\n`.repeat(9),
              );
            if (answers)
              change(remote, (data) => addToReview(data, "c.md", "2026-12-01"));
          });
          gitSetup(local, ["pull"]);
          push(remote, () => (first ? rename : add)(remote));
          (first ? add : rename)(local);
          expect(await publishGitVault(local)).toMatchObject({
            kind: "pushed",
          });
          gitSetup(remote, ["pull"]);
          for (const at of [local, remote])
            expect(
              reviewFile
                .read(at)
                .data?.notes.map((note) => note.path)
                .sort(),
            ).toEqual(answers ? [expected, "c.md"].sort() : [expected]);
        } finally {
          fs.rmSync(path.dirname(local), { recursive: true, force: true });
        }
      },
    );
  });

  it("does not move the schedule of a deleted day to the next day", async () => {
    const { local, remote } = makeLinkedClones();
    const text = (day: string) =>
      `# ${day}\n\n## Plan\n\n- [ ] Inbox\n- [ ] Mail\n\n## Notes\n\n## Done\n`;
    try {
      push(remote, () =>
        fs.writeFileSync(
          path.join(remote, "2026-12-01.md"),
          text("2026-12-01"),
        ),
      );
      gitSetup(local, ["pull"]);
      push(remote, () => {
        fs.rmSync(path.join(remote, "2026-12-01.md"));
        fs.writeFileSync(
          path.join(remote, "2026-12-02.md"),
          text("2026-12-02"),
        );
      });
      // Git takes this for a rename.
      expect(
        gitSetup(remote, ["diff", "--name-status", "-M", "HEAD~1", "HEAD"]),
      ).toMatch(/^R/);
      const { revision } = reviewFile.read(local);
      reviewFile.write(
        local,
        vaultFileText(addToReview(NO_REVIEW, "2026-12-01.md", "2026-12-26")),
        revision,
      );
      expect(await publishGitVault(local)).toMatchObject({ kind: "pushed" });
      expect(
        reviewFile.read(local).data?.notes.map((note) => note.path),
      ).toEqual(["2026-12-01.md"]);
    } finally {
      fs.rmSync(path.dirname(local), { recursive: true, force: true });
    }
  });

  it("keeps the first lock of a Vault inside, whose folder was renamed", async () => {
    const { local, remote } = makeLinkedClones();
    try {
      push(remote, () => {
        fs.mkdirSync(path.join(remote, "Inner/.copper"), { recursive: true });
        fs.writeFileSync(path.join(remote, "Inner/a.md"), "a\n");
        fs.writeFileSync(path.join(remote, "Inner/.copper/x.json"), "{}\n");
      });
      gitSetup(local, ["pull"]);
      push(remote, () => setLock(path.join(remote, "Inner"), "a.md", true));
      renamePath(local, "Inner", "In2");
      await publishGitVault(local);
      expect(fs.readdirSync(path.join(local, "In2/.copper")).sort()).toEqual([
        "locks.json",
        "x.json",
      ]);
      expect(isLocked(local, "In2/a.md")).toBe(true);
    } finally {
      fs.rmSync(path.dirname(local), { recursive: true, force: true });
    }
  });

  describe("a Vault inside, whose folder was renamed", () => {
    const note = (at: string, more = {}) => ({
      path: at,
      due: "2026-12-28",
      days: 0,
      ...more,
    });
    const answer = { due: "2026-12-31", days: 3, last: "2026-12-28" };
    const review = (...notes: object[]) => vaultFileText({ version: 1, notes });
    const line = (day: number) =>
      `${JSON.stringify({ at: `2026-12-0${day}T09:00:00.000Z`, field: "title" })}\n`;
    const REVIEW = ".copper/review.json";
    const HISTORY = ".copper/tasks/activity/A-1.jsonl";
    const sync = async (
      theirs: (at: string) => void,
      ours: (at: string) => void,
      check: (at: string) => void,
      lists: Record<string, string> = {},
    ) => {
      const { local, remote } = makeLinkedClones();
      try {
        push(remote, () => {
          const at = path.join(remote, "Inner");
          for (const [name, text] of Object.entries({
            "a.md": "a text\n",
            "b.md": "b text\n",
            "c.md": "c text\n",
            ".copper/x.json": "{}\n",
            ...lists,
          })) {
            fs.mkdirSync(path.dirname(path.join(at, name)), {
              recursive: true,
            });
            fs.writeFileSync(path.join(at, name), text);
          }
        });
        gitSetup(local, ["pull"]);
        push(remote, () => theirs(path.join(remote, "Inner")));
        renamePath(local, "Inner", "In2");
        ours(path.join(local, "In2"));
        expect(await publishGitVault(local)).toMatchObject({
          kind: "pushed",
          siblingPaths: [],
        });
        gitSetup(remote, ["pull"]);
        for (const at of [local, remote]) {
          expect(gitSetup(at, ["ls-files", "Inner"])).toBe("");
          check(path.join(at, "In2"));
        }
      } finally {
        fs.rmSync(path.dirname(local), { recursive: true, force: true });
      }
    };
    const notesOf = (at: string) =>
      JSON.parse(fs.readFileSync(path.join(at, REVIEW), "utf8")).notes;

    it("does not come back when the other computer changed its lists", () =>
      sync(
        (at) => {
          fs.writeFileSync(
            path.join(at, REVIEW),
            review(note("a.md", answer), note("b.md"), note("c.md")),
          );
          fs.appendFileSync(path.join(at, HISTORY), line(3));
        },
        () => {},
        (at) => {
          expect(notesOf(at)).toEqual([
            note("a.md", answer),
            note("b.md"),
            note("c.md"),
          ]);
          expect(readActivity(at, "A-1")).toHaveLength(3);
        },
        {
          [REVIEW]: review(note("a.md"), note("b.md"), note("c.md")),
          [HISTORY]: line(1) + line(2),
        },
      ));

    it("joins answers that Git can't join", () =>
      sync(
        (at) =>
          fs.writeFileSync(
            path.join(at, REVIEW),
            review(note("a.md", answer), note("b.md"), note("c.md")),
          ),
        (at) =>
          fs.writeFileSync(
            path.join(at, REVIEW),
            review(
              note("a.md", { due: "2026-12-29" }),
              note("b.md", answer),
              note("c.md"),
            ),
          ),
        (at) =>
          expect(notesOf(at)).toEqual([
            note("a.md", answer),
            note("b.md", answer),
            note("c.md"),
          ]),
        { [REVIEW]: review(note("a.md"), note("b.md"), note("c.md")) },
      ));

    it("keeps the first locks of both computers", () =>
      sync(
        (at) => setLock(at, "a.md", true),
        (at) => setLock(at, "b.md", true),
        (at) => expect(readLocks(at)).toEqual(["a.md", "b.md"]),
      ));
  });

  it("gives no answer to a new note that is like a deleted one", () => {
    const fresh = { path: "a.md", due: "2026-12-27", days: 0 };
    const other = { path: "t2.md", due: "2026-12-29", days: 0 };
    const answered = {
      path: "a.md",
      due: "2026-12-31",
      days: 3,
      last: "2026-12-28",
    };
    const text = (...notes: object[]) => vaultFileText({ version: 1, notes });
    const write = (at: string, contents: string) =>
      fs.writeFileSync(path.join(at, ".copper/review.json"), contents);
    return both(
      "review.json",
      text(fresh),
      (at) => {
        // Git takes this for a rename.
        fs.renameSync(path.join(at, "a.md"), path.join(at, "t2.md"));
        write(at, text(other));
      },
      (at) => write(at, text(answered)),
      (at) =>
        expect(
          JSON.parse(
            fs.readFileSync(path.join(at, ".copper/review.json"), "utf8"),
          ).notes,
        ).toEqual([answered, other]),
    );
  });

  it("joins the history of an issue from two computers", () => {
    const line = (day: number, by: string) =>
      `${JSON.stringify({ at: `2026-12-0${day}T09:00:00.000Z`, by, field: "title" })}\n`;
    const file = ".copper/tasks/activity/A-1.jsonl";
    const write = (text: string) => (at: string) =>
      fs.writeFileSync(path.join(at, file), text);
    return both(
      "tasks/activity/A-1.jsonl",
      line(1, "first"),
      write(line(1, "first") + line(3, "ours")),
      write(line(1, "first") + line(2, "theirs") + line(4, "theirs")),
      (at) =>
        expect(readActivity(at, "A-1").map(({ by }) => by)).toEqual([
          "first",
          "theirs",
          "ours",
          "theirs",
        ]),
    );
  });

  it("keeps the later review of a note that two computers answered", () => {
    const list = (...notes: object[]) =>
      Buffer.from(JSON.stringify({ version: 1, notes }));
    const note = (at: string, last: string, days: number) => ({
      path: at,
      due: "2027-01-01",
      days,
      last,
    });
    const merged = mergeData(
      ".copper/review.json",
      list(note("a", "2026-12-01", 1), note("b", "2026-12-01", 1)),
      list(note("a", "2026-12-05", 2)),
      list(note("a", "2026-12-06", 3), note("b", "2026-12-01", 1)),
    );
    expect(JSON.parse(merged ?? "").notes).toEqual([
      note("a", "2026-12-06", 3),
    ]);
    // Damage on one side is not hidden, and notes are never joined.
    expect(
      mergeData(".copper/review.json", null, list(), Buffer.from("{")),
    ).toBeUndefined();
    expect(mergeData("a.md", null, null, null)).toBeUndefined();
  });

  it("names a damaged list instead of a note", async () => {
    const { local } = makeLinkedClones();
    try {
      fs.mkdirSync(path.join(local, ".copper"), { recursive: true });
      fs.writeFileSync(path.join(local, ".copper/locks.json"), "{");
      expect(await publishGitVault(local)).toMatchObject({
        kind: "error",
        reason: "locks_damaged",
        changedPaths: [],
      });
    } finally {
      fs.rmSync(path.dirname(local), { recursive: true, force: true });
    }
  });

  it("takes a merge back that follows a note into a locked folder", async () => {
    const { local, remote } = makeLinkedClones();
    try {
      const long = Array.from({ length: 30 }, (_, n) => `Line ${n}`).join("\n");
      push(remote, () =>
        fs.writeFileSync(path.join(remote, "a.md"), `${long}\n`),
      );
      gitSetup(local, ["pull"]);
      push(remote, () =>
        fs.writeFileSync(path.join(remote, "a.md"), `${long}\nMore\n`),
      );
      fs.mkdirSync(path.join(local, "L"));
      fs.renameSync(path.join(local, "a.md"), path.join(local, "L/a.md"));
      setLock(local, "L", true);
      expect(await publishGitVault(local)).toMatchObject({
        kind: "error",
        reason: "locked",
        changedPaths: ["L/a.md"],
      });
      expect(fs.readFileSync(path.join(local, "L/a.md"), "utf8")).toBe(
        `${long}\n`,
      );
      expect(fs.existsSync(path.join(local, ".git/MERGE_HEAD"))).toBe(false);
    } finally {
      fs.rmSync(path.dirname(local), { recursive: true, force: true });
    }
  });
});

it("gives cards the first picture and enough text", () => {
  put("a.png", PNG);
  put("with.md", `![](a.png)\n${"word ".repeat(100)}`);
  put("without.md", "x");
  indexVault(db, root);
  const [one, two] = ["with.md", "without.md"].map((name) =>
    noteRecords(db).find(({ path }) => path === name),
  );
  expect(one).toMatchObject({ image: "a.png" });
  expect(one?.snippet).toHaveLength(320);
  expect(two).not.toHaveProperty("image");
});
