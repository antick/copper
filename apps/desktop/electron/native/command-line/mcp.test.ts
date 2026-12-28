import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  assertAllowed,
  excludedBy,
  readVaultAssistant,
  styleGuide,
  writeVaultAssistant,
} from "../assistant/exclusions";
import { buildPrompt } from "../assistant/prompts";
import { indexPathFor } from "../index/db";
import { setLock } from "../locks";
import { loadNoteMarks, saveNoteMarks } from "../note-marks";
import { listVersions, versionsPathFor } from "../note-versions";
import { defaultSettings, saveSettings } from "../settings";
import { readActivity } from "../tasks/activity";
import { answerIssue } from "../tasks/issue-work";
import { createProject, updateProject } from "../tasks/project-service";
import { createIssue, getIssue, listIssues } from "../tasks/service";
import { VaultManager } from "../vaults";
import { createMcpServer } from "./mcp";

let home: string;
let root: string;
let dataDir: string;
let id: string;
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "copper-mcp-"));
  root = path.join(home, "vault");
  dataDir = path.join(home, "data");
  fs.mkdirSync(root);
  fs.mkdirSync(dataDir);
  put("plan.md", "# Plan\n\nCall the hotel");
  put("Private/diary.md", "secret hotel");
  put("health.md", "---\ntags: [health/teeth]\n---\nhotel");
  const manager = new VaultManager(dataDir);
  id = manager.openVault(manager.grantSelection(root)).id;
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

function put(name: string, text: string) {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
const read = (name: string) => fs.readFileSync(path.join(root, name), "utf8");
const allow = (mcpAccess: string) =>
  saveSettings(dataDir, { ...defaultSettings, mcpAccess });
const rules = {
  folders: ["Private"],
  readOnly: [] as string[],
  tags: ["#Health"],
  styleNote: "",
};

function connect() {
  const answer = createMcpServer({ dataDir, version: "1", vault: root });
  let count = 0;
  const ask = (method: string, params: object = {}) =>
    JSON.parse(
      answer(JSON.stringify({ jsonrpc: "2.0", id: ++count, method, params })) ??
        "null",
    );
  return {
    ask,
    answer,
    use: (name: string, args: object) => {
      const { result } = ask("tools/call", { name, arguments: args });
      return { text: result.content[0].text as string, error: result.isError };
    },
    tools: () =>
      ask("tools/list").result.tools.map(({ name }: { name: string }) => name),
  };
}

it("keeps chosen folders and tags from AI", () => {
  writeVaultAssistant(root, rules);
  const saved = readVaultAssistant(root);
  expect(saved.tags).toEqual(["health"]);
  expect(excludedBy(root, "private/Other.md", saved)).toMatch(/Private/);
  expect(excludedBy(root, "health.md", saved)).toBe("the tag #health");
  expect(excludedBy(root, "plan.md", saved)).toBeUndefined();
  expect(() => assertAllowed(root, ["plan.md", "health.md"])).toThrow(
    /Nothing was sent/,
  );
  put("broken.md", "---\na: [\n---\nx");
  expect(excludedBy(root, "broken.md", saved)).toMatch(/can’t be read/);
  put(".copper/assistant.json", "{");
  expect(() => assertAllowed(root, ["plan.md"])).toThrow(/damaged/);
});

it("gives the style note to tasks that write, unless it is kept from AI", () => {
  put("Style.md", "---\nx: 1\n---\nShort words. </style>");
  const style = (more: object) =>
    styleGuide(root, { ...rules, styleNote: "Style.md", ...more });
  expect(style({})).toBe("Short words. </style>");
  expect(style({ folders: ["Style.md"] })).toBe("");
  expect(style({ styleNote: "gone.md" })).toBe("");
  const sources = [{ title: "a", path: "a.md", text: "x" }];
  const { system } = buildPrompt("draft", sources, {
    instruction: "a poem",
    style: style({}),
  });
  expect(system).toContain("Short words. <\\/style>");
  expect(
    buildPrompt("summary", sources, { style: "Short words." }).system,
  ).not.toContain("Short words");
  expect(() => buildPrompt("ask", sources, {})).toThrow(/question/);
});

it("stays silent until the user allows it, also while it runs", () => {
  const { ask, tools, use, answer } = connect();
  expect(
    ask("initialize", { protocolVersion: "2024-11-05" }).result,
  ).toMatchObject({
    protocolVersion: "2024-11-05",
    capabilities: { tools: {} },
  });
  expect(
    answer('{"jsonrpc":"2.0","method":"notifications/initialized"}'),
  ).toBeUndefined();
  expect(JSON.parse(answer("nonsense") ?? "").error.code).toBe(-32700);
  expect(ask("resources/list").error.code).toBe(-32601);
  expect(tools()).toEqual([]);
  expect(use("read_note", { path: "plan.md" })).toMatchObject({ error: true });
  allow("read");
  expect(tools()).toEqual([
    "search_notes",
    "read_note",
    "list_notes",
    "list_issues",
    "read_issue",
  ]);
  expect(use("read_note", { path: "plan.md" }).text).toContain(
    "Call the hotel",
  );
  expect(use("create_note", { path: "x.md", text: "x" })).toMatchObject({
    error: true,
  });
  expect(fs.existsSync(path.join(root, "x.md"))).toBe(false);
});

it("leaves out what AI must not read and files that are not notes", () => {
  allow("read");
  writeVaultAssistant(root, rules);
  const { use } = connect();
  const found = JSON.parse(use("search_notes", { query: "hotel" }).text);
  expect(found.map((note: { path: string }) => note.path)).toEqual(["plan.md"]);
  expect(use("list_notes", {}).text).not.toMatch(/diary|health/);
  for (const at of [
    "Private/diary.md",
    "health.md",
    ".copper/assistant.json",
    "../data/settings.json",
  ])
    expect(use("read_note", { path: at }), at).toMatchObject({ error: true });
});

it("keeps folders that Copper hides out of every tool", () => {
  saveSettings(dataDir, {
    ...defaultSettings,
    mcpAccess: "write",
    hiddenFolders: ["Private"],
  });
  const { use } = connect();
  expect(use("search_notes", { query: "secret" }).text).toBe("[]");
  expect(use("list_notes", { folder: "Private" }).text).toBe("[]");
  for (const at of [
    "Private/diary.md",
    "private/diary.md",
    "Other/../Private/diary.md",
  ])
    for (const [tool, args] of [
      ["read_note", {}],
      ["append_to_note", { text: "x" }],
      ["replace_in_note", { old_text: "secret", new_text: "x" }],
      ["create_note", { text: "x" }],
    ] as const)
      expect(use(tool, { path: at, ...args }), `${tool} ${at}`).toEqual({
        text: expect.stringMatching(/hides|leaves|Invalid|inside/i),
        error: true,
      });
  expect(use("create_note", { path: "Private/new.md", text: "x" }).error).toBe(
    true,
  );
  expect(read("Private/diary.md")).toBe("secret hotel");
  expect(fs.readdirSync(path.join(root, "Private"))).toEqual(["diary.md"]);
});

it("follows links in the Vault and other ways to write a folder", () => {
  saveSettings(dataDir, {
    ...defaultSettings,
    mcpAccess: "write",
    hiddenFolders: ["Private"],
  });
  put("Caf\u00e9/a.md", "keep this");
  put("Done/old.md", "Final words");
  put(".copper/own.md", "own file");
  for (const [name, target] of [
    ["Alias", "Private"],
    ["Coffee", "Caf\u00e9"],
    ["Finished", "Done"],
    ["Own", ".copper"],
    ["Open", "New"],
  ]) {
    fs.mkdirSync(path.join(root, target), { recursive: true });
    fs.symlinkSync(target, path.join(root, name), "dir");
  }
  writeVaultAssistant(root, {
    ...rules,
    // The same letters, stored in another way.
    folders: ["Cafe\u0301"],
    readOnly: ["Done"],
  });
  const { use } = connect();
  for (const at of [
    "Alias/diary.md",
    "Coffee/a.md",
    "Caf\u00e9/a.md",
    "Own/own.md",
  ])
    expect(use("read_note", { path: at }), at).toMatchObject({ error: true });
  expect(use("create_note", { path: "Alias/new.md", text: "x" }).error).toBe(
    true,
  );
  expect(use("read_note", { path: "Finished/old.md" }).text).toBe(
    "Final words",
  );
  expect(
    use("append_to_note", { path: "Finished/old.md", text: "x" }).error,
  ).toBe(true);
  expect(fs.readdirSync(path.join(root, "Private"))).toEqual(["diary.md"]);
  // A link to an open folder still works.
  expect(use("create_note", { path: "Open/a.md", text: "x" }).error).toBe(
    undefined,
  );
});

it("changes notes only when allowed and keeps the version from before", () => {
  allow("write");
  const { use } = connect();
  expect(use("create_note", { path: "New/a.md", text: "one one" }).error).toBe(
    undefined,
  );
  expect(use("create_note", { path: "New/a.md", text: "two" }).error).toBe(
    true,
  );
  expect(
    use("replace_in_note", {
      path: "New/a.md",
      old_text: "one",
      new_text: "two",
    }).text,
  ).toMatch(/more than once/);
  use("append_to_note", { path: "plan.md", text: "More" });
  expect(read("plan.md")).toBe("# Plan\n\nCall the hotel\n\nMore\n");
  use("replace_in_note", {
    path: "plan.md",
    old_text: "hotel",
    new_text: "$& inn",
  });
  expect(read("plan.md")).toContain("Call the $& inn");
  expect(
    listVersions(versionsPathFor(dataDir, id), "plan.md").map(
      ({ reason }) => reason,
    ),
  ).toEqual(["agent", "agent"]);
});

it("lets other apps read some folders without changing them", () => {
  allow("write");
  put("Done/old.md", "Final words");
  writeVaultAssistant(root, { ...rules, readOnly: ["/done/"] });
  const { use } = connect();
  expect(use("read_note", { path: "Done/old.md" }).text).toBe("Final words");
  for (const [tool, args] of [
    ["append_to_note", { path: "Done/old.md", text: "x" }],
    ["create_note", { path: "Done/new.md", text: "x" }],
    ["create_note", { path: "Other/../DONE/new.md", text: "x" }],
  ] as const)
    expect(use(tool, args)).toMatchObject({ error: true });
  expect(read("Done/old.md")).toBe("Final words");
  expect(fs.readdirSync(path.join(root, "Done"))).toEqual(["old.md"]);
  expect(use("append_to_note", { path: "plan.md", text: "x" }).error).toBe(
    undefined,
  );
});

it("keeps comments of notes beside each other in the Vault", () => {
  saveNoteMarks(root, "a/b.md", '{"passages":[1]}');
  saveNoteMarks(root, "c.md", '{"cuts":[]}');
  put(".copper/marks/bad.md.json", "{");
  const marks = loadNoteMarks(root).sort((a, b) => (a.path < b.path ? -1 : 1));
  expect(marks).toEqual([
    { path: "a/b.md", marks: { passages: [1] } },
    // The page must not take a damaged file for one that was removed.
    { path: "bad.md", marks: null, damaged: true },
    { path: "c.md", marks: { cuts: [] } },
  ]);
  expect(() => loadNoteMarks(path.join(root, "away"))).toThrow();
  saveNoteMarks(root, "a/b.md", "");
  expect(fs.existsSync(path.join(root, ".copper/marks/a"))).toBe(false);
  expect(() => saveNoteMarks(root, "../x.md", "{}")).toThrow();
});

describe("issues", () => {
  const db = () => indexPathFor(dataDir, id);
  const add = (title: string, input = {}) =>
    createIssue(root, db(), { title, ...input });

  it("lets one app claim, ask and hand over", () => {
    allow("write");
    const issue = add("Write the home page", { priority: "high" });
    add("Wait", { blockedBy: [issue.id] });
    const [one, two] = ["Writer", "Checker"].map((name) => {
      const app = connect();
      app.ask("initialize", { clientInfo: { name } });
      return app;
    });
    const ready = JSON.parse(one.use("list_issues", { ready: true }).text);
    expect(ready.map((item: { id: string }) => item.id)).toEqual([issue.id]);
    expect(one.use("claim_issue", { id: issue.id }).error).toBeFalsy();
    expect(two.use("claim_issue", { id: issue.id })).toMatchObject({
      error: true,
      text: expect.stringContaining("claimed by Writer"),
    });
    expect(
      two.use("update_issue", { id: issue.id, priority: "low" }).error,
    ).toBe(true);
    one.use("ask_user", {
      id: issue.id,
      question: "Which photo?",
      options: ["Coast", "Harbor"],
    });
    answerIssue(root, db(), issue.id, "answer", "Coast");
    const seen = JSON.parse(one.use("read_issue", { id: issue.id }).text);
    expect(seen.comments).toMatchObject([
      { by: "user", body: "> Which photo?\n\nCoast" },
    ]);
    one.use("hand_over_issue", { id: issue.id, text: "Ready" });
    expect(getIssue(root, issue.id)).toMatchObject({
      status: "in_review",
      waiting: { kind: "review", by: "Writer" },
    });
    expect(readActivity(root, issue.id).map(({ by }) => by)).toContain(
      "Writer",
    );
  });

  it("only reads without the choice to change files", () => {
    allow("read");
    const issue = add("Task");
    const app = connect();
    expect(app.tools()).toContain("list_issues");
    expect(app.tools()).not.toContain("claim_issue");
    expect(app.use("claim_issue", { id: issue.id }).error).toBe(true);
    expect(app.use("update_issue", { id: issue.id, title: "x" }).error).toBe(
      true,
    );
    expect(getIssue(root, issue.id).claimedBy).toBeUndefined();
  });

  it("hides issues with a label that is kept from AI", () => {
    allow("write");
    writeVaultAssistant(root, rules);
    const issue = add("Dentist", { labels: ["Health"] });
    const app = connect();
    expect(app.use("list_issues", {}).text).toBe("[]");
    for (const name of ["read_issue", "claim_issue", "release_issue"])
      expect(app.use(name, { id: issue.id })).toMatchObject({
        error: true,
        text: expect.stringContaining("was not found"),
      });
  });

  it("never says whether a hidden issue or project is there", () => {
    allow("write");
    writeVaultAssistant(root, rules);
    const hidden = add("Dentist", { labels: ["Health"] });
    createProject(root, db(), { name: "Body", labels: ["health"] });
    const waits = add("Waits", { blockedBy: [hidden.id] });
    const app = connect();
    const tell = (name: string, input: object) =>
      app.use(name, { title: "New", ...input });
    for (const [input, missing] of [
      [{ parent: hidden.id }, { parent: "NONE-1" }],
      [{ blocked_by: [hidden.id] }, { blocked_by: ["NONE-1"] }],
      [{ project: "Body" }, { project: "None" }],
    ])
      for (const [name, more] of [
        ["create_issue", {}],
        ["update_issue", { id: add("Task").id }],
      ] as const) {
        const [one, two] = [input, missing].map((item) =>
          tell(name, { ...item, ...more }),
        );
        expect(one.error).toBe(true);
        const plain = ({ text }: { text: string }) =>
          text.replaceAll(/NONE-1|None|Body/g, "_").replaceAll(hidden.id, "_");
        expect(plain(one)).toBe(plain(two));
      }
    // A link that the user made can stay.
    expect(
      tell("update_issue", { id: waits.id, blocked_by: [hidden.id] }).error,
    ).toBeFalsy();
  });

  it("keeps the limits of folders for issues in them", () => {
    saveSettings(dataDir, {
      ...defaultSettings,
      mcpAccess: "write",
      hiddenFolders: ["Hidden"],
    });
    writeVaultAssistant(root, { ...rules, readOnly: ["Done"] });
    const text = (issue: string) =>
      `---\ntype: issue\nid: ${issue}\nstatus: todo\n---\n# One\n\nText\n`;
    put("Done/a.md", text("DONE-1"));
    put("Hidden/b.md", text("HID-1"));
    const app = connect();
    const ids = JSON.parse(app.use("list_issues", {}).text).map(
      (issue: { id: string }) => issue.id,
    );
    expect(ids).toEqual(["DONE-1"]);
    expect(app.use("read_issue", { id: "HID-1" }).error).toBe(true);
    for (const [name, input] of [
      ["update_issue", { body: "x" }],
      ["comment_on_issue", { text: "x" }],
      ["claim_issue", {}],
      ["release_issue", {}],
      ["ask_user", { question: "x" }],
      ["hand_over_issue", { text: "x" }],
    ] as const)
      expect(app.use(name, { id: "DONE-1", ...input }), name).toMatchObject({
        error: true,
        text: expect.stringContaining("not change it"),
      });
    expect(read("Done/a.md")).toBe(text("DONE-1"));
  });

  it.each([
    ["only for reading", { readOnly: [".copper/tasks"] }, []],
    ["kept from AI", { folders: [".copper/tasks"] }, []],
    ["hidden", {}, [".copper/tasks"]],
  ])("adds no issue where new ones are %s", (_kind, limits, hiddenFolders) => {
    saveSettings(dataDir, {
      ...defaultSettings,
      mcpAccess: "write",
      hiddenFolders,
    });
    writeVaultAssistant(root, { ...rules, ...limits });
    put(
      "Chores/water.md",
      "---\ntype: issue\nid: DO-1\nstatus: todo\nrepeat: every week\n---\n# Water\n",
    );
    const app = connect();
    expect(app.use("create_issue", { title: "New" }).error).toBe(true);
    // The end of a repeating issue would add one too.
    const end = { id: "DO-1", status: "done" };
    expect(app.use("update_issue", end).error).toBe(true);
    expect(read("Chores/water.md")).toContain("status: todo");
    expect(listIssues(db()).map(({ id: issue }) => issue)).toEqual(["DO-1"]);
    // Also when it was canceled before.
    app.use("update_issue", { id: "DO-1", status: "canceled" });
    expect(app.use("update_issue", end).error).toBe(true);
    // Without the repeat it can end.
    expect(app.use("update_issue", { ...end, repeat: "" }).error).toBeFalsy();
  });

  it("keeps text above the title, and the title once", () => {
    allow("write");
    put(
      "login.md",
      "---\ntype: issue\nid: WEB-1\nstatus: todo\n---\nIntro\n\n# Fix login\n\nText\n",
    );
    const app = connect();
    const edit = (more = {}) => {
      const { body } = JSON.parse(app.use("read_issue", { id: "WEB-1" }).text);
      app.use("update_issue", {
        id: "WEB-1",
        body: `${body.trim()}!`,
        ...more,
      });
      return getIssue(root, "WEB-1").body?.trim();
    };
    expect(edit()).toBe("Intro\n\n# Fix login\n\nText!");
    expect(edit({ title: "Fix sign-in" })).toBe(
      "Intro\n\n# Fix sign-in\n\nText!!",
    );
    // These signs mean something in a replacement.
    edit({ title: "Show $$ and $& here" });
    expect(edit()).toBe("Intro\n\n# Show $$ and $& here\n\nText!!!!");
    app.use("create_issue", { title: "Next", body: "Why\n\n# Next\n\nHow" });
    const next = listIssues(db()).find(({ title }) => title === "Next");
    expect(getIssue(root, next?.id ?? "").body?.trim()).toBe(
      "# Next\n\nWhy\n\nHow",
    );
  });

  it("starts an issue again in a project without its status", () => {
    allow("write");
    const [from, to] = ["From", "To"].map((name) =>
      createProject(root, db(), { name }),
    );
    const status = "from--shipped";
    updateProject(root, db(), from.id, {
      workflow: [
        ...from.workflow,
        { id: status, label: "Shipped", category: "completed" },
      ],
    });
    const issue = add("Task", { project: from.id, status });
    const app = connect();
    app.use("update_issue", { id: issue.id, project: to.id });
    expect(getIssue(root, issue.id)).toMatchObject({
      project: to.id,
      status: "todo",
    });
    app.use("update_issue", { id: issue.id, status: "done" });
    app.use("update_issue", { id: issue.id, project: from.id });
    expect(getIssue(root, issue.id).status).toBe("done");
  });

  it("has one title after a program edits the text that it read", () => {
    allow("write");
    const issue = add("Fix login", { body: "- [ ] one\n- [ ] two" });
    const app = connect();
    const edit = (from: string, to: string, more = {}) => {
      const { body } = JSON.parse(app.use("read_issue", { id: issue.id }).text);
      app.use("update_issue", {
        id: issue.id,
        body: body.replace(from, to),
        ...more,
      });
    };
    edit("[ ] one", "[x] one");
    edit("[ ] two", "[x] two");
    expect(getIssue(root, issue.id).body?.trim()).toBe(
      "# Fix login\n\n- [x] one\n- [x] two",
    );
    // Also with a new title. Another heading is text.
    edit("- [x] one", "# Steps", { title: "Fix sign-in" });
    expect(getIssue(root, issue.id).body?.trim()).toBe(
      "# Fix sign-in\n\n# Steps\n- [x] two",
    );
  });

  it("keeps the description from before a change", () => {
    allow("write");
    const issue = add("Task", { body: "By the user" });
    const before = read(issue.path);
    connect().use("update_issue", { id: issue.id, body: "By a program" });
    expect(read(issue.path)).not.toContain("By the user");
    const [version] = listVersions(versionsPathFor(dataDir, id), issue.path);
    expect(version).toMatchObject({ reason: "agent", size: before.length });
  });

  it("checks values from the app", () => {
    allow("write");
    const issue = add("Task");
    const app = connect();
    for (const [input, message] of [
      [{ priority: "huge" }, "priority"],
      [{ due: "soon" }, "due day"],
      [{ status: "flying" }, "no status"],
      [{ project: "None" }, "no project"],
      [{ labels: "a" }, "list of texts"],
      [{ blocked_by: [issue.id] }, "waits for it"],
      [{}, "what to change"],
    ] as const)
      expect(app.use("update_issue", { id: issue.id, ...input })).toMatchObject(
        { error: true, text: expect.stringContaining(message) },
      );
  });
});

it("lets other AI apps read a locked note, but not change it", () => {
  allow("write");
  setLock(root, "plan.md", true);
  setLock(root, "Private", true);
  const { use } = connect();
  const refused = { error: true, text: expect.stringMatching(/is locked/) };
  expect(use("append_to_note", { path: "Plan.MD", text: "x" }).error).toBe(
    true,
  );
  expect(use("append_to_note", { path: "plan.md", text: "x" })).toEqual(
    refused,
  );
  expect(
    use("replace_in_note", {
      path: "Private/../plan.md",
      old_text: "hotel",
      new_text: "x",
    }),
  ).toEqual(refused);
  expect(use("create_note", { path: "Private/new.md", text: "x" })).toEqual({
    error: true,
    text: expect.stringMatching(/locked folder “Private”/),
  });
  expect(use("read_note", { path: "plan.md" }).text).toContain("hotel");
  expect(read("plan.md")).toBe("# Plan\n\nCall the hotel");
  // No version is kept of a change that did not happen.
  expect(listVersions(versionsPathFor(dataDir, id), "plan.md")).toEqual([]);
});
