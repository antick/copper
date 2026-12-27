import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  configDir: "",
  vaults: { listRecent: () => [] as { id: string; path: string }[] },
}));
vi.mock("electron", () => ({ app: {}, Menu: { buildFromTemplate: vi.fn() } }));
vi.mock("./state", () => ({ appState: state }));

import {
  installRecentNotes,
  moveRecentNotes,
  recentItems,
  refreshRecentNotes,
  rememberNote,
} from "./recent-notes";

let vault: string;
const labels = () => recentItems().map(({ label }) => label);
const write = (name: string) => {
  fs.mkdirSync(path.dirname(path.join(vault, name)), { recursive: true });
  fs.writeFileSync(path.join(vault, name), "");
};
beforeEach(() => {
  state.configDir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-recent-"));
  vault = path.join(state.configDir, "Home");
  state.vaults.listRecent = () => [{ id: "v", path: vault }];
  for (const name of ["Work/Plan.md", "Tea.md", "Sea.md"]) {
    write(name);
    rememberNote("v", name);
  }
});
afterEach(() => fs.rmSync(state.configDir, { recursive: true, force: true }));

it("follows notes that move, also with their folder", () => {
  const changed = vi.fn();
  installRecentNotes(vi.fn(), changed);
  expect(labels()).toEqual(["Sea", "Tea", "Plan"]);
  fs.renameSync(path.join(vault, "Tea.md"), path.join(vault, "Coffee.md"));
  moveRecentNotes("v", "Tea.md", "Coffee.md");
  fs.renameSync(path.join(vault, "Work"), path.join(vault, "Old"));
  moveRecentNotes("v", "Work", "Old");
  changed.mockClear();
  moveRecentNotes("another", "Sea.md", "Lake.md");
  moveRecentNotes("v", "Se", "La");
  expect(changed).not.toHaveBeenCalled();
  expect(labels()).toEqual(["Sea", "Coffee", "Plan"]);
  rememberNote("v", "Old/Plan.md");
  expect(labels()).toEqual(["Plan", "Sea", "Coffee"]);
});

it("leaves out a note that is gone, but not a Vault that is away", () => {
  const changed = vi.fn();
  installRecentNotes(vi.fn(), changed);
  fs.rmSync(path.join(vault, "Sea.md"));
  refreshRecentNotes();
  expect(changed).toHaveBeenCalledTimes(2);
  expect(labels()).toEqual(["Tea", "Plan"]);
  // A drive that is not connected comes back with its notes.
  state.vaults.listRecent = () => [];
  expect(labels()).toEqual(["Sea", "Tea", "Plan"]);
});
