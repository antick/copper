// Run from apps/desktop after pnpm build with a graphical session.
// Checks the palette, link previews, tables, format bar, to-dos, mentions, version history
// and quick capture against real files, the real index and a real repository.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import electron from "electron";
import { _electron } from "playwright-core";

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "copper-notes-test-"));
const vault = path.join(profile, "NotesTest");
fs.mkdirSync(path.join(vault, "Garden"), { recursive: true });
const file = (name) => path.join(vault, name);
const read = (name) => fs.readFileSync(file(name), "utf8");
const git = (...args) =>
  execFileSync(
    "git",
    ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
    { cwd: vault },
  );

fs.writeFileSync(file("Garden/Seed list.md"), "# Seed list\n\nRunner beans\n");
fs.writeFileSync(file("Plan.md"), "# Plan\n\nBeans in April\n");
git("init", "-q", "-b", "main");
git("add", "-A");
git("-c", "commit.gpgsign=false", "commit", "-qm", "First plan");
fs.writeFileSync(
  file("Plan.md"),
  "# Plan\n\nBeans in May, from the [[Seed list]]\n\n| Bed | Plant |\n| --- | --- |\n| North | Beans |\n\n- [ ] Order seeds [due:: 2020-01-02]\n- [ ] Dig\n",
);
git("add", "-A");
git("-c", "commit.gpgsign=false", "commit", "-qm", "Wait for the frost");
fs.writeFileSync(file("Log.md"), "Talked about the seed list today.\n");

const canonical = fs.realpathSync(vault);
const id = createHash("sha256").update(canonical).digest("hex");
fs.writeFileSync(
  path.join(profile, "recent-vaults.json"),
  JSON.stringify({ vaults: [{ id, name: "NotesTest", path: canonical }] }),
);
const env = { ...process.env, COPPER_USER_DATA_DIR: profile };
delete env.ELECTRON_RUN_AS_NODE;
const app = await _electron.launch({
  executablePath: electron,
  args: ["."],
  env,
  timeout: 15000,
});
let quit = false;
// Closing can wait for an answer that nobody gives, so never hang.
const watchdog = setTimeout(() => {
  console.error("The check took too long.");
  app.process().kill("SIGKILL");
  process.exit(1);
}, 45_000);

async function until(check, what) {
  const end = Date.now() + 8000;
  while (!check()) {
    assert.ok(Date.now() < end, `Timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  const button = (name) => page.getByRole("button", { name }).first();
  const dialogOf = (name) => page.getByRole("dialog", { name });
  await app.evaluate(({ dialog }) => {
    // Stands in for the user, who allows Git in this Vault.
    dialog.showMessageBox = async () => ({
      response: 1,
      checkboxChecked: false,
    });
  });
  await page.getByText("NotesTest", { exact: true }).first().click();
  await button(/All Notes/).waitFor();
  // This card is for people who update. It covers controls in a small window.
  await page
    .getByRole("button", { name: "Close what is new" })
    .click({ timeout: 4000 })
    .catch(() => {});

  // Palette: finds a note by its text, and runs with the keyboard alone.
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("runner");
  const palette = dialogOf("Command palette");
  await palette.getByRole("group", { name: "In notes" }).waitFor();
  await palette.getByRole("option", { name: /Seed list/ }).waitFor();
  await page.keyboard.press("Enter");
  await page.locator(".cm-content", { hasText: "Runner beans" }).waitFor();
  console.log("ok palette");

  // Mentions: the log names the open note without a link.
  // A narrow window starts without the Properties pane.
  const properties = page.getByRole("button", { name: "Show properties" });
  if (await properties.isVisible()) await properties.click();
  await button("Link in Log").click();
  await until(
    () => read("Log.md").includes("[[Seed list|seed list]]"),
    "the mention becomes a link",
  );
  await page.getByText("Unlinked mentions").waitFor({ state: "detached" });
  // In a narrow window the pane lies over the note.
  await button("Close properties").click();
  console.log("ok mentions");

  // Editor: a drawn table and a preview of the linked note.
  await page.keyboard.press("ControlOrMeta+p");
  await page.keyboard.type("plan");
  await page.keyboard.press("Enter");
  await page.locator(".cm-copper-table td", { hasText: "North" }).waitFor();
  await page.locator(".cm-copper-wiki").first().hover();
  await page
    .locator(".copper-link-preview", { hasText: "Runner beans" })
    .waitFor();
  console.log("ok editor");

  // Format bar: a click formats the text on disk, and the choice is saved.
  await page.locator(".cm-line", { hasText: "Beans in May" }).dblclick({
    position: { x: 12, y: 8 },
  });
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  await bar.getByRole("button", { name: "Bold" }).click();
  await until(() => read("Plan.md").includes("**Beans** in May"), "bold text");
  await bar.getByRole("button", { name: "Bold" }).click();
  await until(() => read("Plan.md").includes("\nBeans in May"), "plain text");
  await button("More file actions").click();
  await page.getByRole("menuitemcheckbox", { name: "Format bar" }).click();
  await bar.waitFor({ state: "detached" });
  const settings = fs
    .readdirSync(profile)
    .find((name) => /settings.*\.json$/.test(name));
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(profile, settings ?? ""), "utf8"))
      .formatBar,
    false,
  );
  console.log("ok format bar");

  // To-dos: checking one changes its line, and undo changes it back.
  await button(/^To-dos/).click();
  const overdue = page.getByRole("region", { name: "Overdue" });
  await overdue.getByRole("checkbox", { name: "Order seeds" }).click();
  await until(
    () => read("Plan.md").includes("- [x] Order seeds [due:: 2020-01-02]"),
    "the to-do is checked",
  );
  await button("Undo").click();
  await until(
    () => read("Plan.md").includes("- [ ] Order seeds [due:: 2020-01-02]"),
    "the to-do is open again",
  );
  await button(/^All \d/).click();
  await button("Actions for Dig").click();
  await page.getByRole("menuitem", { name: "Turn into issue" }).click();
  await until(
    () => /\n- Dig \(\[ISSUE-1\]\(/.test(read("Plan.md")),
    "the line links to the issue",
  );
  console.log("ok to-dos");

  // History: Git is off until it is allowed. A restore can be undone.
  const before = read("Plan.md");
  await openPlan();
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("version history");
  await page.keyboard.press("Enter");
  const history = dialogOf("Version history");
  // Copper's own versions come first. Git has a place of its own.
  await history.getByRole("button", { name: /Before a change/ }).waitFor();
  await history.getByRole("button", { name: "Git", exact: true }).click();
  await history.getByRole("button", { name: "Enable Git…" }).click();
  await history.getByRole("button", { name: /First plan/ }).click();
  await history.locator("ins", { hasText: "Beans in April" }).waitFor();
  await history.getByRole("button", { name: "Restore" }).click();
  await until(
    () => read("Plan.md") === "# Plan\n\nBeans in April\n",
    "the first version is back",
  );
  await page.locator(".cm-content", { hasText: "Beans in April" }).waitFor();
  await button("Undo").click();
  await until(() => read("Plan.md") === before, "the restore is undone");
  assert.equal(git("log", "--oneline").toString().trim().split("\n").length, 2);
  console.log("ok history");

  // Capture: the small window saves an issue and a note, and nothing else.
  const opened = app.waitForEvent("window", { timeout: 8000 });
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("quick capture");
  await page.keyboard.press("Enter");
  const capture = await opened;
  capture.setDefaultTimeout(8000);
  await capture.getByRole("button", { name: "Issue" }).click();
  await capture.locator(".cm-content").click();
  await capture.keyboard.type("Water beans tomorrow !!! #garden");
  await capture.getByText("High", { exact: true }).waitFor();
  await capture.keyboard.press("ControlOrMeta+Enter");
  const issues = path.join(vault, ".copper", "tasks", "issues");
  await until(
    () => fs.readdirSync(issues).some((name) => name.includes("water-beans")),
    "the issue is saved",
  );
  const issue = fs.readFileSync(
    path.join(
      issues,
      fs.readdirSync(issues).find((name) => name.includes("water-beans")),
    ),
    "utf8",
  );
  assert.match(issue, /priority: high/);
  assert.match(issue, /- garden/);
  assert.match(issue, /# Water beans\n/);
  const refused = await capture.evaluate(async (vaultId) => {
    const results = [];
    for (const [command, args] of [
      ["read_file", { vaultId, path: "Plan.md" }],
      ["save_file", { vaultId, path: "Plan.md", contents: "x" }],
      ["git_history", { vaultId, path: "Plan.md" }],
    ])
      results.push(
        await window.copperDesktop.invoke(command, args).then(
          () => "allowed",
          () => "refused",
        ),
      );
    return results;
  }, id);
  assert.deepEqual(refused, ["refused", "refused", "refused"]);
  console.log("ok capture");

  async function openPlan() {
    await page.keyboard.press("ControlOrMeta+p");
    await page.keyboard.type("plan");
    await page.keyboard.press("Enter");
    await page.locator(".cm-content", { hasText: "Beans in May" }).waitFor();
  }
} catch (error) {
  const picture = path.join(os.tmpdir(), "copper-linked-notes-failure.png");
  await app.windows()[0]?.screenshot({ path: picture });
  console.error(`See ${picture}`);
  throw error;
} finally {
  const exited = new Promise((resolve) => app.process().once("exit", resolve));
  // Playwright's close waits for the capture window, which only hides. Under
  // Playwright, quitting can take some seconds on macOS.
  await app
    .evaluate(({ app: copper }) => void setTimeout(() => copper.quit(), 50))
    .catch(() => {});
  let limit;
  quit = await Promise.race([
    exited.then(() => true),
    new Promise((resolve) => {
      limit = setTimeout(() => resolve(false), 15_000);
    }),
  ]);
  clearTimeout(limit);
  if (!quit) app.process().kill("SIGKILL");
  await exited;
  clearTimeout(watchdog);
  fs.rmSync(profile, { recursive: true, force: true });
}
assert.ok(quit, "Copper must quit after the capture window was used");
