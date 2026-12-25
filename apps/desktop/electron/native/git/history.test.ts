import fs from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { gitSetup, initRepo, makeTempDir, writeFile } from "./git-fixture";
import { noteHistory, noteVersion } from "./history";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0))
    fs.rmSync(dir, { recursive: true, force: true });
});
function repo() {
  const root = makeTempDir("copper-git-history-");
  temps.push(root);
  initRepo(root);
  return root;
}
function commit(root: string, message: string) {
  gitSetup(root, ["add", "-A"]);
  gitSetup(root, ["commit", "-m", message]);
}

describe("note history", () => {
  it("lists the commits of a note across a rename", async () => {
    const root = repo();
    writeFile(root, "Old name.md", "one\ntwo\nthree\nfour\n");
    writeFile(root, "other.md", "x\n");
    commit(root, "Start");
    writeFile(root, "Old name.md", "one\ntwo\nthree\nfour\nfive\n");
    commit(root, "Add five\n\nMore text");
    writeFile(root, "other.md", "y\n");
    commit(root, "Unrelated");
    gitSetup(root, ["mv", "Old name.md", "Ünew [a].md"]);
    writeFile(root, "Ünew [a].md", "one\ntwo\nTHREE\nfour\nfive\n");
    commit(root, "Rename");

    const history = await noteHistory(root, "Ünew [a].md");
    expect(
      history.map(({ subject, path, from, added, removed }) => ({
        subject,
        path,
        from,
        added,
        removed,
      })),
    ).toEqual([
      {
        subject: "Rename",
        path: "Ünew [a].md",
        from: "Old name.md",
        added: 1,
        removed: 1,
      },
      {
        subject: "Add five",
        path: "Old name.md",
        from: undefined,
        added: 1,
        removed: 0,
      },
      {
        subject: "Start",
        path: "Old name.md",
        from: undefined,
        added: 4,
        removed: 0,
      },
    ]);
    const [renamed, , start] = history;
    const latest = await noteVersion(
      root,
      renamed.commit,
      renamed.path,
      renamed.from,
    );
    expect(latest.text).toContain("THREE");
    expect(latest.diff).toContain("-three");
    expect(latest.diff).not.toContain("+one");
    expect((await noteVersion(root, start.commit, start.path)).text).toBe(
      "one\ntwo\nthree\nfour\n",
    );
  });

  it("is empty without commits and for a new note", async () => {
    const root = repo();
    writeFile(root, "a.md", "a\n");
    expect(await noteHistory(root, "a.md")).toEqual([]);
    commit(root, "A");
    writeFile(root, "b.md", "b\n");
    expect(await noteHistory(root, "b.md")).toEqual([]);
  });

  it("accepts only full commit ids and paths in the Vault", async () => {
    const root = repo();
    writeFile(root, "a.md", "a\n");
    commit(root, "A");
    for (const bad of ["HEAD", "--output=x", "abc123"])
      await expect(noteVersion(root, bad, "a.md")).rejects.toThrow(
        "Invalid version",
      );
    const [{ commit: id }] = await noteHistory(root, "a.md");
    await expect(noteVersion(root, id, "../a.md")).rejects.toThrow();
    await expect(noteHistory(root, "../a.md")).rejects.toThrow();
  });

  it("has no text for a version that deleted the note", async () => {
    const root = repo();
    writeFile(root, "a.md", "a\n");
    commit(root, "A");
    fs.rmSync(`${root}/a.md`);
    commit(root, "Delete");
    const [deleted] = await noteHistory(root, "a.md");
    expect(await noteVersion(root, deleted.commit, "a.md")).toMatchObject({
      text: null,
      unreadable: false,
    });
  });

  it("never gives text that would lose letters", async () => {
    const root = repo();
    fs.writeFileSync(`${root}/a.md`, Buffer.from("Café plan\n", "latin1"));
    commit(root, "Old encoding");
    writeFile(root, "a.md", "Café plan\n");
    commit(root, "UTF-8");
    const [now, old] = await noteHistory(root, "a.md");
    expect(await noteVersion(root, now.commit, "a.md")).toMatchObject({
      text: "Café plan\n",
      unreadable: false,
    });
    expect(await noteVersion(root, old.commit, "a.md")).toMatchObject({
      text: null,
      unreadable: true,
    });
  });
});
