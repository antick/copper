import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { loadSketchLibrary, saveSketchLibrary } from "./sketch-library";

it("keeps shapes, and reports a damaged file instead of hiding it", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-shapes-"));
  onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
  expect(loadSketchLibrary(dir)).toEqual([]);
  const items = [{ id: "a", status: "unpublished", elements: [] }];
  saveSketchLibrary(dir, items);
  expect(loadSketchLibrary(dir)).toEqual(items);
  const file = path.join(dir, "sketch-library.json");
  expect(JSON.parse(fs.readFileSync(file, "utf8"))).toMatchObject({
    type: "excalidrawlib",
    version: 2,
  });
  fs.writeFileSync(file, "{");
  expect(() => loadSketchLibrary(dir)).toThrow("could not be read");
});
