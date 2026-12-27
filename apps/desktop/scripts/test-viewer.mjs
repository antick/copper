// Run from apps/desktop after pnpm build, with a graphical session.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import electron from "electron";
import { _electron } from "playwright-core";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-reader-"));
const folder = path.join(dir, "Documents");
fs.mkdirSync(folder);
const file = path.join(folder, "My file.md");
const second = path.join(folder, "other.markdown");
const env = { ...process.env, COPPER_USER_DATA_DIR: path.join(dir, "profile") };
delete env.ELECTRON_RUN_AS_NODE;
const executablePath = process.env.COPPER_TEST_BINARY || electron;
const args = process.env.COPPER_TEST_BINARY ? [] : ["."];
const original =
  "# Test\n\n## Heading\n\n[Other](other.markdown)\n\n~~~mermaid\ngraph LR\n A-->B\n~~~";
fs.writeFileSync(file, original);
fs.writeFileSync(second, "# Second");
const app = await _electron.launch({
  executablePath,
  args: [...args, file],
  env,
  timeout: 15000,
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.locator("h1").waitFor();
  assert.equal(app.windows().length, 1);
  assert.equal(await page.evaluate(() => Boolean(window.copperDesktop)), false);
  await page.getByText("Outline", { exact: true }).click();
  await page.locator("article img").waitFor();
  await page.getByRole("button", { name: "Heading", exact: true }).click();
  await page.setViewportSize({ width: 420, height: 620 });
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.getByLabel("Copy or export").selectOption("HTML");
  await page.getByText(/HTML · done/).waitFor();
  const pdf = path.join(dir, "test.pdf");
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, pdf);
  await page.getByLabel("Copy or export").selectOption("Save PDF");
  await page.getByText(/PDF export saved/).waitFor();
  assert.equal(fs.readFileSync(pdf).subarray(0, 4).toString(), "%PDF");
  assert.equal(fs.readFileSync(file, "utf8"), original);
  await page.getByText("Edit", { exact: true }).click();
  await page.locator(".cm-content").waitFor();
  await page.keyboard.press(
    process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End",
  );
  await page.keyboard.type(" hello");
  await page.keyboard.press("ControlOrMeta+s");
  await page.waitForFunction(() => document.body.innerText.includes("Saved"));
  assert(fs.readFileSync(file, "utf8").endsWith(" hello"));
  await page.keyboard.type(" draft");
  fs.writeFileSync(file, "# External");
  await page.getByText(/Changed on disk/).waitFor();
  await page.keyboard.press("ControlOrMeta+s");
  await page.getByText(/File changed on disk/).waitFor();
  assert.equal(fs.readFileSync(file, "utf8"), "# External");
  spawn(executablePath, [...args, pathToFileURL(second).href], {
    env,
    stdio: "ignore",
  }).unref();
  await page.locator("h1", { hasText: "Second" }).waitFor();
  assert.equal(await page.getByRole("tab").count(), 2);
  fs.writeFileSync(second, "# Refreshed");
  await page.locator("h1", { hasText: "Refreshed" }).waitFor();
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 1;
  });
  const opened = app.waitForEvent("window", { timeout: 10000 });
  await page.getByLabel("Document actions").selectOption("workspace");
  const workspace = await opened;
  workspace.setDefaultTimeout(10000);
  await workspace.locator(".cm-content").first().waitFor();
  await workspace.getByRole("button", { name: "Reading mode" }).click();
  await workspace.locator("article h1", { hasText: "Refreshed" }).waitFor();
  console.log("Viewer and workspace handoff passed");
} finally {
  await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
  await app.close().catch(() => {});
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
