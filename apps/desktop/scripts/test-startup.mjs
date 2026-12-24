// Starts the built app and checks that a window opens with a working bridge.
// Run from apps/desktop after pnpm build. On Linux it needs no display.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import electron from "electron";
import { _electron } from "playwright-core";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-startup-"));
const env = { ...process.env, COPPER_USER_DATA_DIR: path.join(dir, "profile") };
delete env.ELECTRON_RUN_AS_NODE;
const args = ["."];
if (process.platform === "linux") args.push("--ozone-platform=headless");
// CI runners block the namespaces Chromium's sandbox needs.
if (process.env.CI && process.platform === "linux") args.push("--no-sandbox");

let app;
try {
  app = await _electron.launch({
    executablePath: electron,
    args,
    env,
    timeout: 30_000,
  });
  const errors = [];
  const page = await app.firstWindow({ timeout: 30_000 });
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(20_000);
  await page.waitForFunction(() => document.body.innerText.trim().length > 0);
  // A command that goes through the preload script to the main process.
  const state = await page.evaluate(() =>
    window.copperDesktop.invoke("assistant_state", {}),
  );
  assert(state && !state.__copperError, JSON.stringify(state));
  // Error codes must survive the bridge: conflict handling depends on them.
  const failure = await page.evaluate(() =>
    window.copperDesktop
      .invoke("read_file", { vaultId: "0".repeat(64), path: "a.md" })
      .then(
        () => null,
        ({ code, message }) => ({ code, message }),
      ),
  );
  assert(failure?.code && failure.message, JSON.stringify(failure));
  assert.deepEqual(errors, []);
  console.log("Built app opened a window and answered a command");
} finally {
  await app?.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
