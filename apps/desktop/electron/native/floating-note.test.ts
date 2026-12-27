import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  moveFloatingNote,
  readFloatingNote,
  saveFloatingNote,
} from "./floating-note";
import { defaultSettings, loadSettings, saveSettings } from "./settings";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-floating-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

it("keeps the chosen note when the window saves older settings", () => {
  const older = loadSettings(dir);
  saveFloatingNote(dir, { vault: "/v", path: "Work/a.md" });
  saveSettings(dir, { ...defaultSettings, ...older, tabSize: 4 });
  expect(readFloatingNote(dir)).toEqual({ vault: "/v", path: "Work/a.md" });
});

it("follows the note and the folders around it", () => {
  const now = () => readFloatingNote(dir)?.path;
  moveFloatingNote(dir, "/v", "a.md", "b.md");
  expect(now()).toBeUndefined();
  saveFloatingNote(dir, { vault: "/v", path: "Work/a.md" });
  moveFloatingNote(dir, "/v", "Work/a.md", "Work/b.md");
  moveFloatingNote(dir, "/v", "Work", "Old/Work");
  expect(now()).toBe("Old/Work/b.md");
  moveFloatingNote(dir, "/other", "Old", "New");
  moveFloatingNote(dir, "/v", "Ol", "New");
  expect(now()).toBe("Old/Work/b.md");
  fs.writeFileSync(path.join(dir, "floating-note.json"), "{");
  expect(now()).toBeUndefined();
});
