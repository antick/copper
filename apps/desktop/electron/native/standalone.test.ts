import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, expect, it } from "vitest";
import {
  launchFiles,
  readDocument,
  relativeAsset,
  saveDocument,
} from "./standalone";

// Match the viewer's canonical paths even when the system temp directory is a symlink.
const root = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "copper-view-")),
);
const file = path.join(root, "My Note.MD");
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
it("resolves launches against the caller and skips switches", () => {
  expect(
    launchFiles(
      ["--test.md", "My Note.MD", "other.markdown", "notes.txt"],
      root,
    ),
  ).toEqual([file, path.join(root, "other.markdown")]);
});
it("preserves unopened bytes and refuses stale edits", () => {
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(file, "abc\r\n");
  const doc = readDocument(file);
  // The viewer works with plain endings. Saving the same text writes nothing.
  expect(doc.text).toBe("abc\n");
  saveDocument(file, doc.hash, doc.text);
  expect(fs.readFileSync(file, "utf8")).toBe("abc\r\n");
  saveDocument(file, doc.hash, "updated");
  expect(() => saveDocument(file, doc.hash, "stale")).toThrow(/changed/);
  expect(fs.readFileSync(file, "utf8")).toBe("updated");
});
it("rejects binary content, traversal, disguised images and symlink escapes", () => {
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(file, "\0");
  expect(() => readDocument(file)).toThrow();
  expect(() => relativeAsset(file, "../a.md", false)).toThrow();
  fs.writeFileSync(path.join(root, "x.png"), "text");
  expect(() => relativeAsset(file, "x.png", true)).toThrow();
  if (process.platform !== "win32") {
    fs.symlinkSync(file, path.join(root, "link.md"));
    expect(() => relativeAsset(file, "link.md", false)).toThrow();
  }
});

it("decodes local desktop URIs and skips remote and malformed input", () => {
  expect(
    launchFiles(
      [
        pathToFileURL(file).href,
        "file://host/share.md",
        "https://example.org/page.md",
        "file:///%GG.md",
      ],
      root,
    ),
  ).toEqual([file]);
});
