// Exports from a terminal with the built app, in every format and without a
// window. Run from apps/desktop after pnpm build. It needs no display.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import electron from "electron";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const home = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "copper-test-export-")),
);
const [profile, vault, out, temp] = ["profile", "Home", "out", "temp"].map(
  (name) => {
    const folder = path.join(home, name);
    fs.mkdirSync(folder);
    return folder;
  },
);
fs.mkdirSync(path.join(vault, "Book"));
fs.writeFileSync(
  path.join(vault, "Book", "1 Sea.md"),
  "# The sea\n\n> [!note]- Closed\n> Hidden depths\n\nWaves and *salt*. See [[2 Land]].\n\n- [ ] Pack\n\n| a | b |\n| - | - |\n| 1 | 2 |\n",
);
fs.writeFileSync(
  path.join(vault, "Book", "2 Land.md"),
  "# The land\n\nHills.\n",
);
// The list of these notes is too long for the arguments of a process.
const MANY = 1_000;
fs.mkdirSync(path.join(vault, "Many"));
for (let note = 0; note < MANY; note++)
  fs.writeFileSync(
    path.join(vault, "Many", `Chapter ${note} of a book with long names.md`),
    `Text ${note} of many.\n`,
  );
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
const env = {
  ...process.env,
  COPPER_USER_DATA_DIR: profile,
  TMPDIR: temp,
  TEMP: temp,
  TMP: temp,
};
for (const name of ["ELECTRON_RUN_AS_NODE", "DISPLAY", "WAYLAND_DISPLAY"])
  delete env[name];
// CI runners block the namespaces Chromium's sandbox needs. The arguments of
// the command line leave no place for a switch.
if (process.env.CI && process.platform === "linux")
  env.ELECTRON_DISABLE_SANDBOX = "1";

const run = promisify(execFile);
const copper = (...args) =>
  run(electron, [".", "export", ...args], { env, timeout: 50_000 });
const at = (name) => path.join(out, name);
// The folder gets a name that every system allows.
const siteName = process.platform === "win32" ? "my.site" : "my: site";
const checks = {
  pdf: async (file) => {
    const data = new Uint8Array(fs.readFileSync(file));
    assert.equal(Buffer.from(data.subarray(0, 5)).toString(), "%PDF-");
    const pdf = await getDocument({ data, verbosity: 0 }).promise;
    const texts = await Promise.all(
      Array.from({ length: pdf.numPages }, async (_, at) =>
        (await (await pdf.getPage(at + 1)).getTextContent()).items
          .map(({ str }) => str)
          .join(" "),
      ),
    );
    // Nobody can open a closed callout on paper.
    assert.match(texts.join(" "), /Hidden depths/);
  },
  html: (file) =>
    assert.match(fs.readFileSync(file, "utf8"), /Waves and <em>salt<\/em>/),
  epub: (file) =>
    assert.match(
      fs.readFileSync(file).subarray(0, 100).toString("latin1"),
      /^PK.*mimetypeapplication\/epub\+zip/s,
    ),
  docx: (file) => {
    const bytes = fs.readFileSync(file).toString("latin1");
    assert.match(bytes, /^PK/);
    assert.ok(bytes.includes("word/document.xml"));
  },
  site: (folder) => {
    const pages = fs
      .readdirSync(folder, { recursive: true })
      .filter((name) => name.endsWith(".html"));
    assert.ok(pages.length >= 2, `The website has ${pages.join(", ")}`);
  },
};

try {
  const failures = (
    await Promise.allSettled([
      ...Object.entries(checks).map(async ([format, check]) => {
        const output = at(format === "site" ? siteName : `book.${format}`);
        const { stdout } = await copper("Book", "-f", format, "-o", output);
        const place = stdout.trim();
        if (format !== "site") assert.equal(place, output);
        await check(place);
      }),
      copper("Many", "-f", "html", "-o", at("many.html")).then(() =>
        assert.match(
          fs.readFileSync(at("many.html"), "utf8"),
          new RegExp(`Text ${MANY - 1} of many`),
        ),
      ),
      // A folder that is not there ends with an error, not with a window.
      assert.rejects(
        copper("Book", "-f", "html", "-o", path.join(out, "no", "a.html")),
        ({ code }) => code === 1,
      ),
    ])
  ).flatMap(({ reason }) => (reason ? [reason] : []));
  if (failures.length) throw new AggregateError(failures, "Exports failed");
  assert.deepEqual(
    fs.readdirSync(temp).filter((name) => name.startsWith("copper-export-")),
    [],
    "Every export clears its own folder away",
  );
  console.log(`Exported ${Object.keys(checks).join(", ")} from a terminal`);
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}
