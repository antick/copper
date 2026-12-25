import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { parseFrontmatter } from "../markdown/frontmatter";
import { moveProperty, updateProperties } from "./properties";
import { createFile, readFile, saveFile } from "./service";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    fs.rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-properties-"));
  roots.push(root);
  createFile(
    root,
    "Note.md",
    "---\nstatus: todo\ntags: [new]\n---\nOriginal\n",
  );
  return root;
}
it("patches only requested properties and keeps the latest body and other properties", () => {
  const root = fixture();
  saveFile(
    root,
    "Note.md",
    "---\nstatus: todo\ntags: [updated]\n---\nNewly saved work\n",
  );
  const [source, revision] = updateProperties(root, "Note.md", {
    status: "done",
  });
  expect(source).toContain("Newly saved work");
  expect(source).toContain("updated");
  expect(source).toContain("status: done");
  expect(revision.hash).toBe(readFile(root, "Note.md")[1].hash);
});
it("refuses stale editor writes without changing the external version", () => {
  const root = fixture();
  const [, before] = readFile(root, "Note.md");
  saveFile(root, "Note.md", "External edit");
  expect(() => saveFile(root, "Note.md", "My draft", before.hash)).toThrow(
    /changed on disk/i,
  );
  expect(readFile(root, "Note.md")[0]).toBe("External edit");
});
it("removes a property that is set to undefined", () => {
  const root = fixture();
  updateProperties(root, "Note.md", { tags: undefined });
  expect(readFile(root, "Note.md")[0]).toBe(
    "---\nstatus: todo\n---\nOriginal\n",
  );
  updateProperties(root, "Note.md", { status: undefined });
  expect(readFile(root, "Note.md")[0]).toBe("Original\n");
  updateProperties(root, "Note.md", { status: undefined });
  expect(readFile(root, "Note.md")[0]).toBe("Original\n");
});

it("changes only the first value of a list, and keeps numbers and checkboxes", () => {
  const root = fixture();
  createFile(
    root,
    "Board.md",
    "---\npeople: [ann, bob]\nyears: [2025, 2026]\npriority: 3\ndone: true\nstatus: todo\n---\n",
  );
  const moved = (name: string, value: string | number | boolean) => {
    moveProperty(root, "Board.md", name, value);
    return parseFrontmatter(readFile(root, "Board.md")[0]).values[name];
  };
  expect(moved("people", "cat")).toEqual(["cat", "bob"]);
  // Already in the list, so it moves to the front.
  expect(moved("people", "bob")).toEqual(["bob"]);
  expect(moved("people", "")).toEqual([]);
  expect(moved("people", "ann")).toEqual(["ann"]);
  expect(moved("years", "2027")).toEqual([2027, 2026]);
  expect(moved("priority", "2")).toBe(2);
  expect(moved("priority", "high")).toBe("high");
  expect(moved("done", "false")).toBe(false);
  expect(moved("done", "")).toBeUndefined();
  // The column's own value says what a note without one gets.
  expect(moved("done", true)).toBe(true);
  expect(moved("status", "done")).toBe("done");
});
