import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, expect, it } from "vitest";
import { indexPathFor } from "../index/db";
import { setLock } from "../locks";
import { listIssues } from "../tasks/service";
import { vaultIdFor } from "../vaults";
import { addLauncher, isLauncher, removeLauncher } from "./launcher";
import { runOnce } from "./receipts";
import { isCommand, runCommand } from "./run";

let dataDir: string;
let root: string;
beforeEach(() => {
  dataDir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "copper-cli-")),
  );
  root = path.join(dataDir, "Home");
  fs.mkdirSync(path.join(dataDir, "Work"));
  fs.mkdirSync(root);
  remember("Home", "Work");
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));

function remember(...names: string[]) {
  const vaults = names.map((name) => {
    const at = path.join(dataDir, name);
    return { id: vaultIdFor(at), name: path.basename(name), path: at };
  });
  fs.writeFileSync(
    path.join(dataDir, "recent-vaults.json"),
    JSON.stringify({ vaults }),
  );
}
function run(args: string[], input: string | null = null) {
  let out = "";
  let error = "";
  const code = runCommand(args, {
    dataDir,
    version: "1.2.3",
    input: () => input,
    print: (text) => {
      out += text;
    },
    printError: (text) => {
      error += text;
    },
  });
  return { code, out, error };
}
const json = (args: string[], input: string | null = null) => {
  const { code, out } = run([...args, "--json"], input);
  expect(out.trim().split("\n")).toHaveLength(1);
  return { code, ...JSON.parse(out) };
};
const read = (relative: string) =>
  fs.readFileSync(path.join(root, relative), "utf8");
const files = (folder = root) =>
  (fs.readdirSync(folder, { recursive: true }) as string[]).sort();

it("leaves everything else to the app", () => {
  for (const args of [[], ["--capture"], ["a.md"], ["constructor"], ["Note"]])
    expect(isCommand(args)).toBe(false);
  expect(isCommand(["search", "a"])).toBe(true);
  expect(run(["help"]).out).toContain("copper search");
  expect(run(["note", "-h"]).out).toContain("copper search");
  expect(run(["version"]).out).toBe("1.2.3\n");
});

it("finds and reads notes, and picks up files made elsewhere", () => {
  fs.mkdirSync(path.join(root, "Private"));
  fs.writeFileSync(path.join(root, "Plan.md"), "# Plan\n\nBeans in April\n");
  fs.writeFileSync(path.join(root, "Private/x.md"), "Beans\n");
  fs.writeFileSync(
    path.join(dataDir, "settings.json"),
    JSON.stringify({ hiddenFolders: ["Private"] }),
  );
  expect(json(["search", "beans"])).toMatchObject({
    code: 0,
    ok: true,
    vault: { name: "Home" },
    results: [{ path: "Plan.md", title: "Plan" }],
  });
  expect(run(["read", "Plan.md"]).out).toBe("# Plan\n\nBeans in April\n");
  expect(json(["read", "./Plan.md"])).toMatchObject({
    path: "Plan.md",
    contents: "# Plan\n\nBeans in April\n",
  });
  expect(run(["search", "nothing"])).toMatchObject({ code: 0, out: "" });
});

it("adds notes from text, a title and another program", () => {
  expect(run(["note", "An idea\nMore"]).out).toBe("An idea.md\n");
  expect(run(["note", "An idea"]).out).toBe("An idea 2.md\n");
  run(["note", "--title", "Log", "--folder", "Notes/Git"], "one\ntwo\n");
  expect(read("Notes/Git/Log.md")).toBe("# Log\n\none\ntwo\n");
  run(["note", "--title", "Empty"]);
  expect(read("Empty.md")).toBe("# Empty\n");
  run(["note", "--title", "Own", "# Heading\n\nText"]);
  expect(read("Own.md")).toBe("# Heading\n\nText\n");
  run(["note", "--", "-5 degrees"]);
  expect(read("-5 degrees.md")).toBe("-5 degrees\n");
});

it("adds issues, Journal entries and boards", () => {
  const issue = json([
    "issue",
    "Call Sam",
    "--due=2026-12-31",
    "--priority=high",
    "--label=work",
    "--label=phone",
    "--body=Ask",
  ]);
  expect(read(issue.path)).toContain("# Call Sam\n\nAsk");
  expect(listIssues(indexPathFor(dataDir, vaultIdFor(root)))).toMatchObject([
    {
      id: issue.id,
      due: "2026-12-31",
      priority: "high",
      labels: ["phone", "work"],
    },
  ]);
  const entry = json(["journal"], "A thought");
  expect(read(entry.path)).toContain("A thought");
  const boxes =
    '{"nodes":[{"id":"a","text":"A"},{"id":"b","text":"B"}],"edges":[{"from":"a","to":"b"}]}';
  expect(run(["board", "--title", "Map: 1"], boxes).out).toBe("Map 1.canvas\n");
  expect(run(["board", "--title", "Map: 1"], boxes).out).toBe(
    "Map 1 2.canvas\n",
  );
  expect(JSON.parse(read("Map 1.canvas")).nodes).toHaveLength(2);
});

it("adds a thing once for a key", () => {
  const args = ["journal", "Once", "--key", "k"];
  const first = json(args);
  expect(first.repeated).toBe(false);
  const before = files();
  expect(json(args)).toEqual({ ...first, repeated: true });
  expect(json(["journal", "Twice", "--key", "k"])).toMatchObject({
    code: 1,
    ok: false,
    error: { code: "key_reused" },
  });
  expect(files()).toEqual(before);
  // Without a key each run adds one.
  run(["journal", "Once"]);
  expect(files().length).toBe(before.length + 1);
});

it("lets a failed run try again, but not one that was cut off", () => {
  const board = ["board", "--title", "Map", "--key", "k"];
  expect(run(board, "{}").code).toBe(1);
  expect(run(board, '{"nodes":[{"id":"a","text":"A"}]}').code).toBe(0);
  const db = new Database(path.join(dataDir, "command-line.db"));
  db.prepare("UPDATE requests SET result = NULL").run();
  db.close();
  expect(json(board, '{"nodes":[{"id":"a","text":"A"}]}').error.code).toBe(
    "unknown_outcome",
  );
  expect(() => runOnce(dataDir, " ", {}, () => 1)).toThrow("1 to 200");
});

it("never adds twice when the answer can't be stored", () => {
  let added = 0;
  const once = () => runOnce(dataDir, "k", {}, () => ++added);
  runOnce(dataDir, undefined, {}, () => 0);
  const db = new Database(path.join(dataDir, "command-line.db"));
  db.exec(
    "CREATE TRIGGER full BEFORE UPDATE ON requests BEGIN SELECT RAISE(ABORT, 'disk full'); END",
  );
  db.close();
  expect(once()).toEqual({ result: 1, repeated: false });
  expect(once).toThrow("Check the Vault");
  expect(added).toBe(1);
});

it("picks a Vault by name, id or path", () => {
  const work = path.join(dataDir, "Work");
  for (const wanted of ["work", work, `${work}/.`, vaultIdFor(work)])
    expect(json(["journal", "Hi", "--vault", wanted]).vault.name).toBe("Work");
  expect(json(["vaults"]).vaults).toHaveLength(2);
  expect(json(["read", "a.md", "--vault", dataDir]).error.code).toBe(
    "not_found",
  );
  fs.mkdirSync(path.join(dataDir, "Old/Home"), { recursive: true });
  remember("Home", "Old/Home");
  expect(run(["journal", "Hi", "--vault", "Home"]).error).toContain(
    "More than one",
  );
  fs.rmSync(path.join(dataDir, "recent-vaults.json"));
  expect(run(["search", "a"]).error).toContain("Open a Vault");
});

it("refuses mistakes and places outside the Vault, and writes nothing", () => {
  fs.writeFileSync(path.join(dataDir, "secret.md"), "secret");
  const before = files(dataDir).filter((name) => !name.includes(".db"));
  for (const [code, ...args] of [
    [2, "note"],
    [2, "note", "two", "texts"],
    [2, "note", "a", "--colour", "red"],
    [2, "search"],
    [2, "search", "a", "--limit", "0"],
    [2, "issue"],
    [2, "issue", "a", "--due", "2026-02-31"],
    [2, "issue", "a", "--priority", "huge"],
    [2, "board"],
    [1, "issue", "a", "--project", "None"],
    [1, "read", "../secret.md"],
    [1, "read", path.join(dataDir, "secret.md")],
    [1, "read", "missing.md"],
    [1, "note", "a", "--folder", "../out"],
    [1, "note", "a", "--folder", ".copper/tasks"],
    [1, "board", "--title", "a", "--folder", ".git", "{}"],
  ] as [number, ...string[]][]) {
    const result = json(args);
    expect([args, result.code, result.ok]).toEqual([args, code, false]);
  }
  expect(files(dataDir).filter((name) => !name.includes(".db"))).toEqual(
    // An index can be made on the way.
    expect.arrayContaining(before),
  );
  expect(files().filter((name) => name.endsWith(".md"))).toEqual([]);
});

it("leaves old task files for the app to move", () => {
  fs.mkdirSync(path.join(root, "Tasks/Issues"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "Tasks/Issues/COP-1-a.md"),
    "---\ntype: issue\nid: COP-1\n---\n# A\n",
  );
  const before = files();
  expect(run(["search", "a"]).error).toContain("Open this Vault in Copper");
  expect(files()).toEqual(before);
});

it("adds and removes only its own command", () => {
  const file = path.join(dataDir, "bin/copper");
  const program = ["/Apps/Sam's Copper", "/app"];
  addLauncher(file, program);
  expect(fs.readFileSync(file, "utf8")).toContain(
    `exec '/Apps/Sam'\\''s Copper' '/app' "$@"`,
  );
  expect(fs.statSync(file).mode & 0o777).toBe(0o755);
  expect(isLauncher(file, program)).toBe(true);
  // An update can move Copper.
  expect(isLauncher(file, ["/other"])).toBe(false);
  addLauncher(file, ["/other"]);
  removeLauncher(file);
  expect(fs.existsSync(file)).toBe(false);
  removeLauncher(file);
  fs.writeFileSync(file, "#!/bin/sh\nmine\n");
  expect(() => addLauncher(file, program)).toThrow("something else");
  expect(() => removeLauncher(file)).toThrow("something else");
  fs.rmSync(file);
  fs.symlinkSync("/usr/bin/true", file);
  expect(() => addLauncher(file, program)).toThrow("something else");
});

it("works on issues for the user", () => {
  const first = json([
    "issue",
    "Water the plants",
    "--plan=2026-12-29",
    "--repeat=every 3 days",
    "--estimate=20",
  ]);
  const second = json(["issue", "Buy pots", `--parent=${first.id}`]);
  run(["issue", "update", first.id, `--blocked-by=${second.id}`]);
  expect(json(["issues", "--ready"]).issues).toMatchObject([
    { id: second.id, parent: first.id },
  ]);
  expect(run(["issues"]).out).toContain("Water the plants");
  expect(run(["issue", "claim", second.id, "--as", "Helper"]).out).toBe(
    `Claimed\t${second.id}\n`,
  );
  expect(json(["issue", "claim", second.id, "--as", "Other"])).toMatchObject({
    code: 1,
    error: { message: expect.stringContaining("claimed by Helper") },
  });
  run([
    "issue",
    "ask",
    second.id,
    "How many?",
    "--option=Two",
    "--option=Three",
    "--as=Helper",
  ]);
  expect(run(["issue", "show", second.id]).out).toContain("# Buy pots");
  expect(json(["issue", "show", second.id]).issue).toMatchObject({
    waiting_on_user: "How many?",
    claimed_by: "Helper",
  });
  run(["issue", "comment", first.id], "From a pipe");
  expect(json(["issue", "show", first.id]).issue).toMatchObject({
    planned: "2026-12-29",
    repeat: "every 3 days",
    estimate_minutes: 20,
    comments: [{ by: "Command line", body: "From a pipe" }],
  });
  expect(
    json(["issue", "update", first.id, "--plan=", "--status=flying"]).code,
  ).toBe(1);
  expect(json(["issue", "update", first.id, "--plan="]).issue.planned).toBe(
    undefined,
  );
});

it("changes an issue once for a key", () => {
  const { id } = json(["issue", "Paint"]);
  const say = (text: string) =>
    json(["issue", "comment", id, text, "--key=one"]);
  expect(say("Done")).toMatchObject({ repeated: false, issue: { id } });
  expect(say("Done")).toMatchObject({ repeated: true, issue: { id } });
  expect(say("Other").error.code).toBe("key_reused");
  expect(json(["issue", "show", id]).issue.comments).toHaveLength(1);
});

it("refuses options that a use of issue does not have", () => {
  const { id } = json(["issue", "Paint"]);
  const before = files();
  for (const [args, name] of [
    [["Other", "--status=done"], "status"],
    [["comment", id, "x", "--priority=low"], "priority"],
    [["claim", id, "--option=x"], "option"],
    [["show", id, "--key=x"], "key"],
  ] as const)
    expect(json(["issue", ...args])).toMatchObject({
      code: 2,
      error: { message: expect.stringContaining(`has no --${name}`) },
    });
  // These take one issue, so nothing after it gets lost.
  for (const args of [
    ["show", id, "ISSUE-2"],
    ["claim", id, "ISSUE-2"],
    ["release", id, "ISSUE-2"],
    ["update", id, "Call the bank", "--priority=high"],
  ])
    expect(json(["issue", ...args])).toMatchObject({
      code: 2,
      error: { message: expect.stringContaining("takes one issue") },
    });
  expect(files()).toEqual(before);
  expect(json(["issue", "show", id]).issue).not.toHaveProperty("claimed_by");
});

it("knows the ids of a parent and of blockers in lower case", () => {
  const [one, two] = ["One", "Two"].map((title) => json(["issue", title]).id);
  const { id } = json(["issue", "Three", `--parent=${one.toLowerCase()}`]);
  run(["issue", "update", id, `--blocked-by=${two.toLowerCase()}`]);
  expect(json(["issue", "show", id]).issue).toMatchObject({
    parent: one,
    blocked_by: [two],
  });
});

it("keeps the text of an issue when there is no input for it", () => {
  const { id, path: file } = json(["issue", "Paint", "--body=The door"]);
  const change = (body: string, input?: string) =>
    run(["issue", "update", id, `--body=${body}`], input).code;
  const text = () => fs.readFileSync(path.join(root, file), "utf8");
  expect(change("-")).toBe(2);
  expect(text()).toContain("The door");
  expect(change("-", "The wall")).toBe(0);
  expect(text()).toContain("The wall");
  expect(change("")).toBe(0);
  expect(text()).not.toContain("The wall");
});

it("still adds an issue with a title that starts like a command", () => {
  expect(json(["issue", "claim"]).title).toBe("claim");
  expect(json(["issue", "update the site"]).title).toBe("update the site");
});

it("adds nothing to a locked folder and says why", () => {
  fs.mkdirSync(path.join(root, "Taxes"));
  setLock(root, "Taxes", true);
  const before = files();
  const boxes = '{"nodes":[{"id":"a","text":"A"}],"edges":[]}';
  for (const command of ["note", "board"])
    expect(
      json([command, "--title", "New", "--folder", "taxes"], boxes),
    ).toMatchObject({ code: 1, ok: false, error: { code: "locked" } });
  expect(run(["note", "x", "--folder", "Taxes"]).error).toContain(
    "is in the locked folder “Taxes”",
  );
  expect(files()).toEqual(before);
});

it("takes values out of an issue with empty text", () => {
  const { id, path: file } = json([
    "issue",
    "Paint",
    "--label=home",
    "--estimate=30",
    "--priority=high",
  ]);
  run(["issue", "update", id, "--label=", "--estimate=", "--priority="]);
  const source = fs.readFileSync(path.join(root, file), "utf8");
  expect(source).not.toMatch(/estimate|home/);
  expect(json(["issue", "show", id]).issue).toMatchObject({
    labels: [],
    priority: "none",
  });
});
