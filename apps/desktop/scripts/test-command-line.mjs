// Checks the command line beside the open app, and calculations, boards from
// outlines and copied text in the app itself. Run `pnpm build` first.
// On Linux it needs no display and leaves the real clipboard alone.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import electron from "electron";
import { _electron } from "playwright-core";

const linux = process.platform === "linux";
const profile = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "copper-")),
);
const vault = path.join(profile, "Home");
fs.mkdirSync(vault);
const file = (name) => path.join(vault, name);
const read = (name) => fs.readFileSync(file(name), "utf8");
fs.writeFileSync(file("Trip.md"), "Days = 3\nDays * 100 = 300\n");
fs.writeFileSync(file("Outline.md"), "- Plan\n  - Buy seeds\n  - Dig\n");
fs.writeFileSync(
  path.join(profile, "recent-vaults.json"),
  JSON.stringify({
    vaults: [
      {
        id: createHash("sha256").update(vault).digest("hex"),
        name: "Home",
        path: vault,
      },
    ],
  }),
);
fs.writeFileSync(
  path.join(profile, "settings.json"),
  JSON.stringify({ captureCopiedText: true }),
);
// A home of its own keeps the added command out of the real one. macOS does not
// look at HOME for that.
const env = {
  ...process.env,
  COPPER_USER_DATA_DIR: profile,
  HOME: profile,
  CFFIXED_USER_HOME: profile,
};
delete env.ELECTRON_RUN_AS_NODE;

const app = await _electron.launch({
  executablePath: electron,
  args: [...(linux ? ["--ozone-platform=headless"] : []), "."],
  env,
  timeout: 15000,
});
const watchdog = setTimeout(() => {
  console.error("The check took too long.");
  app.process().kill("SIGKILL");
  process.exit(1);
}, 50_000);
const run = promisify(execFile);
async function copper(...args) {
  const { stdout } = await run(electron, [".", ...args], {
    env,
    timeout: 15000,
  });
  return stdout;
}
async function until(check, what) {
  const end = Date.now() + 8000;
  while (!(await check())) {
    assert.ok(Date.now() < end, `Timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

let quit = false;
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  const palette = async (words) => {
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type(words);
    await page.keyboard.press("Enter");
  };
  await page.getByText("Home", { exact: true }).first().click();
  await page.getByRole("button", { name: /All Notes/ }).waitFor();

  // Several commands at once, while the app adds issues to the same Vault.
  let running = true;
  const fromApp = (async () => {
    const vaultId = createHash("sha256").update(vault).digest("hex");
    const made = [];
    while (running)
      made.push(
        await page.evaluate(
          (payload) => window.copperDesktop.invoke("create_issue", payload),
          { vaultId, title: `App ${made.length}` },
        ),
      );
    return made.map(({ id }) => id);
  })();
  const added = await Promise.all(
    Array.from({ length: 6 }, (_, n) =>
      copper("issue", `Task ${n}`, "--json", "--key", `task-${n}`),
    ),
  ).finally(() => {
    running = false;
  });
  const ids = added.map((line) => JSON.parse(line).id);
  const all = [...ids, ...(await fromApp)];
  assert.ok(all.length > 6, "the app added issues too");
  assert.equal(new Set(all).size, all.length, "every issue has its own id");
  const again = JSON.parse(
    await copper("issue", "Task 0", "--json", "--key", "task-0"),
  );
  assert.deepEqual([again.id, again.repeated], [ids[0], true]);
  await copper("note", "From the terminal");
  await page
    .locator(".copper-note-row", { hasText: "From the terminal" })
    .waitFor();
  const found = JSON.parse(await copper("search", "terminal", "--json"));
  assert.equal(found.results[0].path, "From the terminal.md");
  await assert.rejects(copper("read", "../settings.json"), { code: 1 });
  console.log("ok commands beside the app");

  // Text from another program, and a reader that stops early.
  const piped = spawn(electron, [".", "note", "--title", "Log"], { env });
  piped.stdin.end("one\ntwo\n");
  await new Promise((resolve) => piped.once("exit", resolve));
  assert.equal(read("Log.md"), "# Log\n\none\ntwo\n");
  fs.writeFileSync(file("Long.md"), "a line\n".repeat(200_000));
  assert.equal(
    (
      await run("sh", ["-c", '"$0" . read Long.md | head -n 1', electron], {
        env,
      })
    ).stdout,
    "a line\n",
  );
  assert.equal(
    (
      await run("sh", ["-c", '"$0" . read Long.md | wc -c', electron], { env })
    ).stdout.trim(),
    String(7 * 200_000),
  );
  fs.rmSync(file("Long.md"));
  if (linux) {
    const { DISPLAY: _, WAYLAND_DISPLAY: __, ...bare } = env;
    const { stdout } = await run(electron, [".", "version"], { env: bare });
    assert.match(stdout, /^\d+\.\d+/);
  }
  console.log("ok pipes and no display");

  // The command that Settings adds.
  assert.equal(
    fs.realpathSync(await app.evaluate((e) => e.app.getPath("home"))),
    profile,
  );
  await page.evaluate(() =>
    window.copperDesktop.invoke("terminal_command", { action: "add" }),
  );
  const launcher = path.join(profile, ".local/bin/copper-dev");
  const { stdout: listed } = await run(launcher, ["vaults"], { env });
  assert.equal(listed, `Home\t${vault}\n`);
  await page.evaluate(() =>
    window.copperDesktop.invoke("terminal_command", { action: "remove" }),
  );
  assert.equal(fs.existsSync(launcher), false);
  console.log("ok added command");

  // An answer is offered, taken, and follows its numbers into the file.
  await page.locator(".copper-note-row", { hasText: "Trip" }).click();
  const editor = page.locator(".cm-content");
  await editor.getByText("Days = 3").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("5");
  await editor.getByText("Days * 100 = 500").waitFor();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("Days * 2 =");
  await page.locator(".cm-copper-offer", { hasText: "10" }).waitFor();
  await page.keyboard.press("Tab");
  await until(
    () => read("Trip.md") === "Days = 5\nDays * 100 = 500\nDays * 2 = 10",
    "the answers are saved",
  );
  console.log("ok calculations");

  await page.locator(".copper-note-row", { hasText: "Outline" }).click();
  await editor.getByText("Buy seeds").waitFor();
  await palette("board from outline");
  await until(() => fs.existsSync(file("Outline board.canvas")), "the board");
  assert.equal(JSON.parse(read("Outline board.canvas")).edges.length, 2);
  await page.locator(".react-flow__node", { hasText: "Buy seeds" }).waitFor();
  assert.equal(read("Outline.md"), "- Plan\n  - Buy seeds\n  - Dig\n");
  console.log("ok board from outline");

  if (linux) {
    const copy = (text) =>
      app.evaluate(({ clipboard }, value) => clipboard.writeText(value), text);
    await copy("A copied quote");
    const opened = app.waitForEvent("window", { timeout: 8000 });
    await palette("quick capture");
    const capture = await opened;
    capture.setDefaultTimeout(8000);
    // The display without a screen makes windows of a fixed size too small.
    await (await app.browserWindow(capture)).evaluate((window) => {
      window.setResizable(true);
      window.setContentSize(560, 260);
    });
    const box = capture.locator(".cm-content", { hasText: "A copied quote" });
    await box.waitFor();
    await capture.getByRole("button", { name: /^Close/ }).click();
    assert.equal(
      await capture.evaluate(() =>
        Object.keys(localStorage).some((key) => key.includes("draft")),
      ),
      false,
    );
    // Typing replaces text that was filled in.
    await copy("Another quote");
    await palette("quick capture");
    await capture.locator(".cm-content", { hasText: "Another" }).waitFor();
    await capture.waitForTimeout(100);
    await capture.keyboard.type("Mine");
    assert.equal(await capture.locator(".cm-content").innerText(), "Mine");
    console.log("ok copied text");
  }
} catch (error) {
  const picture = path.join(os.tmpdir(), "copper-command-line-failure.png");
  await app
    .windows()[0]
    ?.screenshot({ path: picture })
    .catch(() => {});
  console.error(`See ${picture}`);
  throw error;
} finally {
  const exited = new Promise((resolve) => app.process().once("exit", resolve));
  await app
    .evaluate(
      ({ app: copperApp }) => void setTimeout(() => copperApp.quit(), 50),
    )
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
assert.ok(quit, "Copper must quit normally");
