// Captures the README and landing page screenshots from the demo preview.
// Start `mise run dev:web --host 127.0.0.1 --port 1422` first, then run
// `node scripts/capture-readme-screenshots.mjs`. It uses the installed Chrome,
// or the browser whose path you add to the command.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const require = createRequire(new URL("apps/desktop/package.json", root));
const { chromium } = require("playwright-core");
const base = "http://127.0.0.1:1422";
const samples = readFileSync(
  new URL("scripts/screenshot-demo.js", root),
  "utf8",
);

const executablePath = process.argv[2];
const browser = await chromium.launch(
  executablePath ? { executablePath } : { channel: "chrome" },
);

async function open(path, ready) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: "light",
  });
  await page.goto(`${base}${path}?preview=1`);
  await page.locator(ready).first().waitFor();
  await page.waitForTimeout(2000);
  return page;
}
const openVault = () => open("/vault/demo-vault", ".cm-editor");
const openFile = async (folder, file) => {
  const page = await openVault();
  await page.getByRole("treeitem", { name: folder, exact: true }).click();
  await page.locator(".copper-note-row", { hasText: file }).click();
  return page;
};
async function capture(page, name) {
  await page.waitForTimeout(2000);
  const path = fileURLToPath(new URL(`docs/images/${name}`, root));
  await page.screenshot({ path });
  console.log(`wrote ${path}`);
}

async function tasks() {
  const page = await openVault();
  await page.evaluate(samples);
  await page.getByRole("button", { name: "Tasks", exact: true }).click();
  await page.getByLabel("Kanban board").waitFor();
  await page.getByRole("button", { name: "Show list" }).click();
  await page.locator("table").waitFor();
  await capture(page, "tasks-list.png");
  await page.locator(".copper-task-project-nav-item").first().click();
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await page.getByLabel("Kanban board").waitFor();
  await page.setViewportSize({ width: 1920, height: 1000 });
  await capture(page, "tasks-board.png");
}

async function library() {
  const page = await openFile("Library", "sample.pdf");
  const line = page.locator(".copper-pdf-scroll .textLayer span").nth(1);
  await line.waitFor();
  await page.waitForTimeout(600);
  const box = await line.boundingBox();
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 1, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 2, y, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Highlight", exact: true }).click();
  await page.getByRole("button", { name: "Highlights (1)" }).click();
  // Wait for the "Highlight saved" message to close.
  await page.waitForTimeout(3000);
  await capture(page, "library.png");
}

try {
  await Promise.all([
    openVault().then((page) => capture(page, "editor.png")),
    open("/settings/appearance", ".copper-settings").then((page) =>
      capture(page, "settings.png"),
    ),
    openFile("Boards", "Plan").then((page) => capture(page, "board.png")),
    tasks(),
    library(),
  ]);
} finally {
  await browser.close();
}
