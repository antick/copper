import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";

const siteUrl = process.env.SITE_URL?.replace(/\/+$/, "");

// Check the actual static output, including React-rendered links and Astro images.
test("the landing page ships working navigation, assets, and honest release links", () => {
  const html = readFileSync("dist/index.html", "utf8");
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
  assert.equal((html.match(/<details\b/g) ?? []).length, 5);
  assert.match(html, /Early release for macOS, Windows, and Linux/);
  assert.match(html, /https:\/\/github.com\/antick\/copper\/releases/);
  if (siteUrl) {
    assert.ok(html.includes(`<link rel="canonical" href="${siteUrl}"`));
    assert.ok(html.includes(`<meta property="og:url" content="${siteUrl}"`));
  } else {
    assert.doesNotMatch(html, /rel="canonical"|property="og:(?:url|image)"/);
  }
  assert.doesNotMatch(html, /<astro-island\b/);
  assert.match(html, /Download Copper/);
  assert.match(
    html,
    /macOS releases are signed and Apple-notarized, with in-app updates/,
  );
  assert.match(html, /Windows and Linux updates use the latest installer/);
  assert.match(
    html,
    /<meta name="description" content="[^"]*notes, tasks, and projects/,
  );
  assert.match(html, /<section id="tasks"/);
  // The drawings repeat what the text says, so readers can skip them.
  assert.equal((html.match(/<article class="detail\b/g) ?? []).length, 5);
  assert.equal(
    (html.match(/class="detail-art" aria-hidden="true"/g) ?? []).length,
    5,
  );
  for (const name of ["editor", "tasks-list", "tasks-board", "settings"]) {
    assert.match(
      html,
      new RegExp(`<img[^>]*src="[^" ]*${name}[^" ]*"[^>]*alt="[^"]+"`),
    );
  }
  for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(html.includes(`id="${target}"`), `Missing anchor: ${target}`);
  }
  for (const [, asset] of html.matchAll(
    /(?:src|href)="(\/_astro\/[^"?#]+)"/g,
  )) {
    assert.ok(existsSync(join("dist", asset)), `Missing asset: ${asset}`);
  }
  const robots = readFileSync("dist/robots.txt", "utf8");
  const sitemap = readFileSync("dist/sitemap.xml", "utf8");
  if (siteUrl) {
    assert.ok(robots.includes(`Sitemap: ${siteUrl}/sitemap.xml`));
    assert.ok(sitemap.includes(`<loc>${siteUrl}/</loc>`));
  } else {
    assert.doesNotMatch(robots, /Sitemap:/);
    assert.doesNotMatch(sitemap, /<loc>/);
  }
});

test("screenshot samples stay in preview and are safe to prepare twice", async () => {
  const source = readFileSync("../../scripts/screenshot-demo.js", "utf8");
  const issues = [];
  const context = {
    URLSearchParams,
    location: { search: "?preview=1" },
    window: {
      copperDesktop: {
        packaged: false,
        invoke: async (command, payload) => {
          if (command === "list_issues") return issues;
          assert.equal(command, "create_issue");
          issues.push(payload);
        },
      },
    },
  };
  const count = await runInNewContext(source, context);
  assert.ok(count > 0);
  assert.equal(await runInNewContext(source, context), count);
  context.location.search = "";
  await assert.rejects(runInNewContext(source, context), /demo preview/);
  assert.equal(issues.length, count);
});
