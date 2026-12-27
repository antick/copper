// Run from apps/desktop after pnpm build with a graphical session.
// Checks notes in their own window, the floating note and the daily note
// against real files and real windows.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import electron from "electron";
import { _electron } from "playwright-core";

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "copper-window-test-"));
const vault = path.join(profile, "WindowTest");
fs.mkdirSync(vault);
const read = (name) => fs.readFileSync(path.join(vault, name), "utf8");
fs.writeFileSync(path.join(vault, "Plan.md"), "# Plan\n\nBeans in May\n");
const canonical = fs.realpathSync(vault);
const id = createHash("sha256").update(canonical).digest("hex");
fs.writeFileSync(
  path.join(profile, "recent-vaults.json"),
  JSON.stringify({ vaults: [{ id, name: "WindowTest", path: canonical }] }),
);
const env = { ...process.env, COPPER_USER_DATA_DIR: profile };
delete env.ELECTRON_RUN_AS_NODE;
const launch = () =>
  _electron.launch({
    executablePath: electron,
    args: ["--use-fake-device-for-media-stream", "."],
    env,
    timeout: 15000,
  });
let app = await launch();
// Closing can wait for an answer that nobody gives, so never hang.
const watchdog = setTimeout(() => {
  console.error("The check took too long.");
  app.process().kill("SIGKILL");
  process.exit(1);
}, 45_000);

async function until(check, what) {
  const end = Date.now() + 8000;
  while (!(await check())) {
    assert.ok(Date.now() < end, `Timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const runIn = (page) => async (command) => {
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type(command);
  await page.getByRole("option", { name: command }).first().click();
};
/** Runs what should end Copper, and says whether it ended. */
async function ends(run) {
  const child = app.process();
  const exited = new Promise((resolve) => child.once("exit", resolve));
  await run().catch(() => {});
  let limit;
  const ended = await Promise.race([
    exited.then(() => true),
    new Promise((resolve) => {
      limit = setTimeout(() => resolve(false), 12_000);
    }),
  ]);
  clearTimeout(limit);
  if (!ended) child.kill("SIGKILL");
  await exited;
  return ended;
}
const quit = () =>
  app.evaluate(({ app: copper }) => void setTimeout(() => copper.quit(), 50));

let passed = false;
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  const run = runIn(page);
  await page.getByText("WindowTest", { exact: true }).first().click();
  await page.getByRole("button", { name: /All Notes/ }).waitFor();
  await page.keyboard.press("ControlOrMeta+p");
  await page.keyboard.type("plan");
  await page.keyboard.press("Enter");
  await page.locator(".cm-content", { hasText: "Beans in May" }).waitFor();

  // A note window edits the same file, and the main window follows.
  let opened = app.waitForEvent("window", { timeout: 8000 });
  await run("Open note in a new window");
  const own = await opened;
  own.setDefaultTimeout(8000);
  const text = own.locator(".cm-content", { hasText: "Beans in May" });
  await text.click();
  await own.keyboard.press("ControlOrMeta+End");
  await own.keyboard.type("Peas in June");
  await until(
    () => read("Plan.md").includes("Peas in June"),
    "own window saves",
  );
  await page.locator(".cm-content", { hasText: "Peas in June" }).waitFor();
  // Going on after a save is no conflict for the main window.
  for (const word of [" and", " some", " plums", " too"]) {
    await own.keyboard.type(word);
    await new Promise((resolve) => setTimeout(resolve, 430));
    await own.keyboard.type(".", { delay: 60 });
    await own.keyboard.type("..", { delay: 60 });
  }
  await until(
    () => read("Plan.md").includes("too..."),
    "own window saves all of it",
  );
  await page.locator(".cm-content", { hasText: "too..." }).waitFor();
  assert.equal(await page.locator(".copper-conflict-banner").count(), 0);

  // Private mode and settings hold for both windows.
  const isPrivate = (window) =>
    window.evaluate(() => "private" in document.documentElement.dataset);
  await own.keyboard.press("ControlOrMeta+Alt+p");
  await until(() => isPrivate(page), "the main window is private too");
  await page.keyboard.press("ControlOrMeta+Alt+p");
  await until(async () => !(await isPrivate(own)), "both can be read again");
  await page.evaluate(async () => {
    const { invoke } = window.copperDesktop;
    const settings = await invoke("load_settings");
    await invoke("save_settings", { settings: { ...settings, fontSize: 21 } });
  });
  await until(
    () =>
      own.evaluate(
        () =>
          document.documentElement.style.getPropertyValue(
            "--editor-font-size",
          ) === "21px",
      ),
    "the note window has the new text size",
  );

  // What belongs to a passage reaches the main window and the Vault too.
  await own.keyboard.press("ControlOrMeta+End");
  await own.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
  await own.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
  await own.keyboard.press("ControlOrMeta+Alt+v");
  await page.locator(".cm-copper-phrase", { hasText: "too" }).waitFor();
  const marks = ".copper/marks/Plan.md.json";
  await until(
    () => fs.existsSync(path.join(vault, marks)) && read(marks).includes("too"),
    "the version of the phrase is in the Vault",
  );
  const refused = await own.evaluate(
    (vaultId) =>
      Promise.all(
        [
          ["close_vault", { vaultId }],
          ["read_file", { vaultId: "0".repeat(64), path: "Plan.md" }],
        ].map(([command, args]) =>
          window.copperDesktop.invoke(command, args).then(
            () => "allowed",
            () => "refused",
          ),
        ),
      ),
    id,
  );
  assert.deepEqual(refused, ["refused", "refused"]);
  // The window goes with its note, and typing goes to the new place.
  const rename = async (name) => {
    await page.keyboard.press("F2");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox").fill(name);
    await dialog.getByRole("textbox").press("Enter");
    // Links to the note can ask for a review first.
    const confirm = dialog.getByRole("button", { name: /^Rename/ });
    await dialog
      .waitFor({ state: "hidden", timeout: 1500 })
      .catch(() => confirm.click());
  };
  await rename("Goals");
  await own.getByText("Goals", { exact: true }).waitFor();
  await own.locator(".cm-content", { hasText: "too..." }).click();
  await own.keyboard.press("ControlOrMeta+End");
  await own.keyboard.type(" Moved.");
  await until(
    () => read("Goals.md").includes("Moved."),
    "the window saves in the new place",
  );
  assert.ok(!fs.existsSync(path.join(vault, "Plan.md")));
  await rename("Plan");
  await own.getByText("Plan", { exact: true }).first().waitFor();
  await own.getByRole("button", { name: "Close window" }).click();
  await until(() => app.windows().length === 1, "own window closes");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await new Promise((resolve) => setTimeout(resolve, 1000));
  assert.equal(await page.locator(".cm-copper-phrase").count(), 1);
  assert.match(read(marks), /too/);
  console.log("ok note window");

  // The floating note stays on top, hides on close and comes back.
  opened = app.waitForEvent("window", { timeout: 8000 });
  await run("Float this note over other apps");
  const floating = await opened;
  floating.setDefaultTimeout(8000);
  await floating.locator(".cm-content", { hasText: "Peas in June" }).waitFor();
  const float = await app.browserWindow(floating);
  assert.equal(await float.evaluate((window) => window.isAlwaysOnTop()), true);
  await floating
    .getByRole("button", { name: "Hide the floating note" })
    .click();
  await until(
    () =>
      float.evaluate((window) => !window.isDestroyed() && !window.isVisible()),
    "the floating note hides",
  );
  console.log("ok floating note");

  // Today's note is made once and opens again after that.
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  await run("Open today's note");
  const daily = () =>
    fs
      .readdirSync(vault, { recursive: true })
      .filter((name) => name.endsWith(`${day}.md`));
  await until(() => daily().length === 1, "the daily note is made");
  await page.locator(".cm-content").first().waitFor();
  await run("Open today's note");
  assert.equal(daily().length, 1);
  console.log("ok daily note");

  // The terminal opens a note in the copy of Copper that already runs.
  const { status } = spawnSync(electron, [".", "open", "Plan.md"], {
    env,
    cwd: process.cwd(),
    timeout: 15_000,
  });
  assert.equal(status, 0);
  await page.locator(".cm-content", { hasText: "Peas in June" }).waitFor();
  console.log("ok terminal");

  // A recording becomes a sound file and a link in the note.
  await run("Record sound in this note");
  const recording = page.getByRole("region", { name: "Recording" });
  await recording.getByRole("timer").filter({ hasText: "0:01" }).waitFor();
  await recording
    .getByRole("button", { name: "Stop and put it in the note" })
    .click();
  await until(
    () => /!\[\[.*Recording .*\.webm\]\]/.test(read("Plan.md")),
    "the recording is in the note",
  );
  const sound = /!\[\[(.*\.webm)\]\]/.exec(read("Plan.md"))?.[1] ?? "";
  assert.ok(fs.statSync(path.join(vault, sound)).size > 500);
  const camera = await page.evaluate(() =>
    navigator.mediaDevices.getUserMedia({ video: true }).then(
      () => "allowed",
      () => "refused",
    ),
  );
  assert.equal(camera, "refused");
  console.log("ok recording");

  // The window keeps its size, and the notes are ready for the Dock.
  const main = await app.browserWindow(page);
  await main.evaluate((window) => window.setSize(1111, 777));
  await until(() => {
    const state = path.join(profile, "window.json");
    return (
      fs.existsSync(state) && fs.readFileSync(state, "utf8").includes('"width"')
    );
  }, "the size is kept");
  assert.match(
    fs.readFileSync(path.join(profile, "recent-notes.json"), "utf8"),
    /Plan\.md/,
  );
  console.log("ok window and recent notes");
  assert.ok(await ends(quit), "Copper quits while a floating note is hidden");
  console.log("ok quit");

  // Outside macOS, Copper ends with its last window that can be seen.
  if (process.platform !== "darwin") {
    app = await launch();
    const again = await app.firstWindow();
    again.setDefaultTimeout(8000);
    await again.getByText("WindowTest", { exact: true }).first().click();
    await again.locator(".cm-content").first().waitFor();
    opened = app.waitForEvent("window", { timeout: 8000 });
    await runIn(again)("Float this note over other apps");
    const small = await opened;
    await small.locator(".cm-content").waitFor();
    await small.getByRole("button", { name: "Hide the floating note" }).click();
    const window = await app.browserWindow(again);
    assert.ok(
      await ends(() =>
        window.evaluate((main) => void setTimeout(() => main.close(), 50)),
      ),
      "Copper ends with its last window while a floating note is hidden",
    );
    console.log("ok last window");
  }
  passed = true;
} catch (error) {
  const picture = path.join(os.tmpdir(), "copper-note-windows-failure.png");
  await app.windows()[0]?.screenshot({ path: picture });
  console.error(`See ${picture}`);
  throw error;
} finally {
  if (!passed && app.process().exitCode === null) await ends(quit);
  clearTimeout(watchdog);
  fs.rmSync(profile, { recursive: true, force: true });
}
