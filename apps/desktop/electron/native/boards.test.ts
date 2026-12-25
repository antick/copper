import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { followBoardRename } from "./boards";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0))
    fs.rmSync(dir, { recursive: true, force: true });
});

it("updates file cards on every board after a rename", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-boards-"));
  temps.push(root);
  fs.mkdirSync(path.join(root, "Boards"));
  const card = {
    id: "a",
    type: "file",
    file: "Notes/plan.md",
    x: 0,
    y: 0,
    width: 1,
    height: 1,
  };
  fs.writeFileSync(
    path.join(root, "Boards/one.canvas"),
    JSON.stringify({ nodes: [card], edges: [] }),
  );
  fs.writeFileSync(
    path.join(root, "two.canvas"),
    JSON.stringify({ nodes: [], edges: [] }),
  );
  fs.writeFileSync(path.join(root, "broken.canvas"), "{");
  expect(followBoardRename(root, "Notes", "Projects/Notes")).toEqual([
    "Boards/one.canvas",
  ]);
  const board = JSON.parse(
    fs.readFileSync(path.join(root, "Boards/one.canvas"), "utf8"),
  );
  expect(board.nodes[0].file).toBe("Projects/Notes/plan.md");
  expect(fs.readFileSync(path.join(root, "broken.canvas"), "utf8")).toBe("{");
});
