// Measures the built app: start, first index, search, a 1 MB note and memory.
// Run from apps/desktop after pnpm build. On Linux it needs no display.
// Pass --report to print the numbers without checking the limits.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import electron from "electron";
import { _electron } from "playwright-core";
import { generateMarkdown } from "./generate-markdown.mjs";

const NOTES = 2_000;
const limits = JSON.parse(
  fs.readFileSync(new URL("./speed-budgets.json", import.meta.url), "utf8"),
);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "copper-speed-"));
const vault = path.join(profile, "Speed");
const WORDS =
  "garden river bridge winter music letter window paper market engine forest silver".split(
    " ",
  );
for (let note = 0; note < NOTES; note++) {
  const folder = path.join(vault, `Folder ${note % 40}`);
  fs.mkdirSync(folder, { recursive: true });
  const word = (offset) => WORDS[(note * 7 + offset * 5) % WORDS.length];
  const text = Array.from(
    { length: 40 },
    (_, line) =>
      `${word(line)} ${word(line + 1)} number ${note * line} near the ${word(line + 2)}.`,
  ).join("\n");
  fs.writeFileSync(
    path.join(folder, `Note ${note}.md`),
    `---\ntags: [${word(1)}]\n---\n# Note ${note}\n\n${text}\n\n- [ ] Task ${note}\n\n[[Note ${(note + 1) % NOTES}]]\n`,
  );
}
fs.writeFileSync(path.join(vault, "Large.md"), generateMarkdown(1024 * 1024));
const canonical = fs.realpathSync(vault);
const id = createHash("sha256").update(canonical).digest("hex");
fs.writeFileSync(
  path.join(profile, "recent-vaults.json"),
  JSON.stringify({ vaults: [{ id, name: "Speed", path: canonical }] }),
);

const env = { ...process.env, COPPER_USER_DATA_DIR: profile };
delete env.ELECTRON_RUN_AS_NODE;
const args = ["."];
if (process.platform === "linux") args.push("--ozone-platform=headless");
if (process.env.CI && process.platform === "linux") args.push("--no-sandbox");

const watchdog = setTimeout(() => {
  console.error("The speed check took too long.");
  process.exit(1);
}, 90_000);
const measured = {};
let app;
try {
  const started = performance.now();
  app = await _electron.launch({
    executablePath: electron,
    args,
    env,
    timeout: 30_000,
  });
  const page = await app.firstWindow({ timeout: 30_000 });
  page.setDefaultTimeout(10_000);
  await page.waitForFunction(() => document.body.innerText.trim().length > 0);
  measured.startMs = performance.now() - started;
  const invoke = (command, payload) =>
    page.evaluate(
      async ([name, values]) => {
        const from = performance.now();
        const value = await window.copperDesktop.invoke(name, values);
        return {
          ms: performance.now() - from,
          count: Array.isArray(value) ? value.length : 0,
        };
      },
      [command, payload],
    );
  await invoke("open_vault", { path: canonical });
  measured.firstIndexMs = (
    await invoke("rebuild_vault_index", { vaultId: id })
  ).ms;
  const times = [];
  for (const query of ["garden", "river bridge", "silver number", "note 77"]) {
    const { ms, count } = await invoke("search_passages", {
      vaultId: id,
      query,
    });
    assert(count > 0, `No results for ${query}`);
    times.push(ms);
  }
  measured.searchMs = Math.max(...times);

  await page.reload();
  await page.getByText("Speed", { exact: true }).first().click();
  await page
    .getByRole("button", { name: /All Notes/ })
    .first()
    .waitFor();
  await page.keyboard.press("ControlOrMeta+p");
  await page.keyboard.type("Large.md");
  await page.getByRole("option", { name: /Large/ }).first().waitFor();
  const before = performance.now();
  await page.keyboard.press("Enter");
  const editor = page.locator(".cm-content").first();
  await editor.waitFor();
  measured.openLargeNoteMs = performance.now() - before;
  await editor.focus();
  const strokes = await page.evaluate(async () => {
    const content = document.querySelector(".cm-content");
    const waits = [];
    for (let at = 0; at < 60; at++) {
      const from = performance.now();
      content.focus();
      document.execCommand("insertText", false, "a");
      await new Promise((resolve) => requestAnimationFrame(resolve));
      waits.push(performance.now() - from);
    }
    return waits.sort((a, b) => a - b);
  });
  measured.keystrokeP95Ms = strokes[Math.floor(strokes.length * 0.95)];
  const memory = await app.evaluate(({ app: electronApp }) =>
    electronApp
      .getAppMetrics()
      .reduce((total, item) => total + item.memory.workingSetSize, 0),
  );
  measured.memoryMb = memory / 1024;

  const slow = [];
  for (const [name, value] of Object.entries(measured)) {
    const limit = limits[name];
    console.log(
      `${name.padEnd(18)} ${value.toFixed(1).padStart(9)}   limit ${limit}`,
    );
    if (value > limit) slow.push(name);
  }
  if (!process.argv.includes("--report"))
    assert.deepEqual(slow, [], `Over the limit: ${slow.join(", ")}`);
} finally {
  clearTimeout(watchdog);
  const child = app?.process();
  await Promise.race([
    app?.close(),
    new Promise((resolve) => setTimeout(resolve, 5_000)),
  ]);
  if (child?.exitCode === null) child.kill("SIGKILL");
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
