import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { indexVault } from "./index/indexer";
import { firstImage } from "./note-image";
import { notesInFolder } from "./search";

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-image-"));
  fs.mkdirSync(path.join(root, "Vault", "Notes", "pics"), { recursive: true });
  fs.writeFileSync(path.join(root, "Vault", "Notes", "pics", "a b.png"), "x");
  fs.writeFileSync(path.join(root, "Vault", "root.jpg"), "x");
  fs.writeFileSync(path.join(root, "secret.png"), "x");
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
const first = (body: string) =>
  firstImage(path.join(root, "Vault"), "Notes/n.md", body);

it("finds the first image that is in the Vault", () => {
  expect(
    first(
      "![](https://a.b/c.png)\n```\n![](pics/a%20b.png)\n```\n![x](gone.png) ![y](<pics/a b.png>)",
    ),
  ).toBe("Notes/pics/a b.png");
  expect(first("![](root.jpg)")).toBe("root.jpg");
  expect(first("![[root.jpg|200]]")).toBe("root.jpg");
});

it("stays in the Vault and ignores other files", () => {
  expect(first("![](../../secret.png)")).toBeNull();
  expect(first("![](file:///etc/x.png) ![[Note]] [a](root.jpg)")).toBeNull();
});

it("comes with the notes of a folder", () => {
  const vault = path.join(root, "Vault");
  fs.writeFileSync(path.join(vault, "Notes", "n.md"), "![](pics/a%20b.png)");
  fs.writeFileSync(path.join(vault, "Notes", "m.md"), "text");
  const db = path.join(root, "index.db");
  indexVault(db, vault);
  const images = Object.fromEntries(
    notesInFolder(db, "all").map((note) => [note.path, note.image]),
  );
  expect(images).toEqual({
    "Notes/n.md": "Notes/pics/a b.png",
    "Notes/m.md": undefined,
  });
});
