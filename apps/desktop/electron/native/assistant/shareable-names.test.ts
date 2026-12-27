import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { indexVault } from "../index/indexer";
import { shareableNames } from "./shareable-names";

let home: string;
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "copper-names-"));
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

const rules = { folders: [], tags: [], readOnly: [], styleNote: "" };
const asked = {
  folders: ["Work", "Private", "Private/Legal", "Privateer"],
  tags: ["plan", "Legal", "health/teeth", "dentist", "gone"],
};

it("leaves out folders and tags that are kept from AI", () => {
  const root = path.join(home, "vault");
  const db = path.join(home, "index.db");
  const notes = {
    "Work/a.md": "#plan",
    "Private/Legal/b.md": "#plan #Legal",
    // A tag beside one that is kept from AI says something about it too.
    "Work/c.md": "#health/teeth #dentist",
  };
  for (const [name, text] of Object.entries(notes)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  indexVault(db, root);
  expect(
    shareableNames(
      root,
      db,
      { ...rules, folders: ["private"], tags: ["health"] },
      asked,
    ),
  ).toEqual({ folders: ["Work", "Privateer"], tags: ["plan"] });
  expect(
    shareableNames(root, db, { ...rules, folders: ["Private"] }, asked).tags,
  ).toEqual(["plan", "health/teeth", "dentist"]);
  expect(shareableNames(root, db, rules, asked)).toEqual(asked);
  expect(shareableNames(root, db, { ...rules, tags: ["health"] }, {})).toEqual({
    folders: [],
    tags: [],
  });
});
