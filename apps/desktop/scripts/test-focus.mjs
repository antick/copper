// Run from apps/desktop after pnpm build with a graphical session.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import electron from "electron";
import { _electron } from "playwright-core";

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "copper-focus-test-"));
const vault = path.join(profile, "FocusTest");
fs.mkdirSync(vault);
const canonical = fs.realpathSync(vault);
const id = createHash("sha256").update(canonical).digest("hex");
fs.writeFileSync(
  path.join(profile, "recent-vaults.json"),
  JSON.stringify({ vaults: [{ id, name: "FocusTest", path: canonical }] }),
);
const env = { ...process.env, COPPER_USER_DATA_DIR: profile };
delete env.ELECTRON_RUN_AS_NODE;
const app = await _electron.launch({
  executablePath: electron,
  args: ["."],
  env,
  timeout: 15000,
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  async function assertStableHover(name) {
    const button = page
      .locator(".focus-space")
      .getByRole("button", { name, exact: true });
    await page.mouse.move(0, 0);
    await button.waitFor();
    const before = await button.boundingBox();
    await button.hover();
    assert.deepEqual(
      await button.boundingBox(),
      before,
      `${name} moved or resized on hover`,
    );
  }
  await page.getByText("FocusTest", { exact: true }).first().click();
  // This card is for people who update. It covers controls in a small window.
  await page
    .getByRole("button", { name: "Close what is new" })
    .click({ timeout: 4000 })
    .catch(() => {});
  await click("Focus");
  await assertStableHover("Start");
  await click("Start");
  await assertStableHover("Pause");
  await page.getByRole("timer").filter({ hasText: /24:/ }).waitFor();
  const opened = app.waitForEvent("window", { timeout: 10000 });
  await click("Floating timer");
  const mini = await opened;
  await mini.waitForFunction(() =>
    Boolean(document.documentElement.dataset.colorTheme),
  );
  assert.equal(await mini.evaluate(() => Boolean(window.copperDesktop)), false);
  const originalTheme = await mini
    .locator("html")
    .getAttribute("data-color-theme");
  await click("Toggle theme");
  await page.waitForFunction(
    (old) => document.documentElement.dataset.colorTheme !== old,
    originalTheme,
  );
  const theme = await page.locator("html").getAttribute("data-color-theme");
  await mini.waitForFunction(
    (expected) => document.documentElement.dataset.colorTheme === expected,
    theme,
  );
  assert.ok(
    await mini.evaluate(() =>
      getComputedStyle(document.body).getPropertyValue("--accent").trim(),
    ),
  );
  await mini.getByText("Pause", { exact: true }).click();
  await page.getByText("Paused", { exact: true }).waitFor();
  await assertStableHover("Resume");
  await mini.getByText("Stop", { exact: true }).click();
  await click("History");
  await page
    .locator(".focus-line")
    .filter({ hasText: "Focus session" })
    .waitFor();
  const read = () =>
    JSON.parse(
      fs.readFileSync(path.join(vault, ".copper", "focus.json"), "utf8"),
    );
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Stop and save"]'),
  );
  assert.equal(read().timer, null);
  assert.equal(read().sessions.length, 1);
  assert.ok(read().sessions[0].seconds >= 1);
  await click("+ Add time");
  await assertStableHover("Save");
  await click("Cancel");
  await click("Timer");
  await click("Stopwatch");
  await click("Start");
  await page
    .getByRole("timer")
    .filter({ hasText: /00:0[1-9]/ })
    .waitFor();
  await click("Pause");
  await page.getByText("Paused", { exact: true }).waitFor();
  await page.reload();
  await click("Focus");
  await page.getByText("Paused", { exact: true }).waitFor();
  assert.equal(read().timer.mode, "Stopwatch");
  console.log("Passed Focus mini window, persistence and paused reload");
} finally {
  await app.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
