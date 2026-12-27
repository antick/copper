import path from "node:path";
import { describe, expect, it } from "vitest";
import { LOCKS_FILE } from "../../shared/locks";
import { normalizeWatchPath } from "./watcher";

describe("watcher", () => {
  it("normalizes create events relative to the vault", () => {
    const root = path.join("/tmp", "vault");
    expect(
      normalizeWatchPath(root, path.join(root, "notes/a.md"), "created"),
    ).toEqual({ type: "created", path: "notes/a.md" });
  });

  it("ignores hidden atomic save files", () => {
    const root = path.join("/tmp", "vault");
    expect(
      normalizeWatchPath(
        root,
        path.join(root, "notes/.a.md.copper-tmp"),
        "created",
      ),
    ).toBeUndefined();
  });

  it("watches Journal entries but not Journal temp files", () => {
    const root = path.join("/tmp", "vault");
    const entry = ".copper/journal/entries/2026/12/20261220-094201-a1b2.md";
    expect(
      normalizeWatchPath(root, path.join(root, entry), "modified"),
    ).toEqual({ type: "modified", path: entry });
    expect(
      normalizeWatchPath(
        root,
        path.join(root, ".copper/journal/entries/2026/12"),
        "created",
      ),
    ).toEqual({ type: "created", path: ".copper/journal/entries/2026/12" });
    expect(
      normalizeWatchPath(
        root,
        path.join(
          root,
          ".copper/journal/entries/2026/12/.20261220-094201-a1b2.md.x.copper-tmp",
        ),
        "created",
      ),
    ).toBeUndefined();
    expect(
      normalizeWatchPath(
        root,
        path.join(root, ".copper/other/a.md"),
        "created",
      ),
    ).toBeUndefined();
  });
});

it("hears of locks, and of no other settings of Copper", () => {
  const root = path.resolve("/vault");
  const heard = (name: string) =>
    normalizeWatchPath(root, path.join(root, name), "modified");
  expect(heard(LOCKS_FILE)).toEqual({ type: "modified", path: LOCKS_FILE });
  expect(heard(".copper/assistant.json")).toBeUndefined();
});
