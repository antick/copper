import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { readAppLink, writeAppLink } from "../../../shared/app-link";
import { exportArgument, readExportArgument } from "../../../shared/export-job";
import { vaultIdFor } from "../vaults";
import { readAppCommand } from "./app-commands";

let dataDir: string;
let root: string;
beforeEach(() => {
  dataDir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "copper-cli-")),
  );
  root = path.join(dataDir, "Home");
  for (const name of ["Trip.md", "Book/2 Two.md", "Book/10 Ten.md", "a.csv"]) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), "# Hi\n");
  }
  fs.mkdirSync(path.join(root, ".copper"));
  fs.writeFileSync(path.join(root, ".copper", "x.md"), "");
  fs.writeFileSync(
    path.join(dataDir, "recent-vaults.json"),
    JSON.stringify({
      vaults: [{ id: vaultIdFor(root), name: "Home", path: root }],
    }),
  );
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
const read = (args: string[], cwd = dataDir) =>
  readAppCommand(args, { dataDir }, cwd);

it("reads links from other apps and nothing else", () => {
  const link = {
    kind: "open",
    vault: "Home",
    path: "A (1)/Ö & b.md",
    heading: "Day + 1",
  } as const;
  expect(writeAppLink(link)).not.toMatch(/[() &]{2}|\(/);
  expect(readAppLink(writeAppLink(link))).toEqual(link);
  expect(readAppLink("copper://today")).toEqual({ kind: "today" });
  expect(readAppLink("copper:search?query=a%20b")).toEqual({
    kind: "search",
    query: "a b",
  });
  for (const bad of [
    "copper://delete?path=a.md",
    "copper://open",
    "https://open?path=a.md",
    "nonsense",
  ])
    expect(readAppLink(bad)).toBeNull();
});

it("opens a file of the Vault, also from a folder inside it", () => {
  const command = read(["open", "2 Two.md"], path.join(root, "Book"));
  if (command?.kind !== "open") throw new Error("not a link");
  expect(readAppLink(command.link)).toMatchObject({ path: "Book/2 Two.md" });
  expect(() => read(["open", "../out.md"])).toThrow();
  expect(() => read(["open", "None.md"])).toThrow(/not in this Vault/);
  expect(read(["search", "x"])).toBeNull();
});

it("plans an export of a note or a folder in reading order", () => {
  expect(read(["export", "Trip.md", "-o", "out.docx"])).toMatchObject({
    kind: "export",
    output: path.join(dataDir, "out.docx"),
    job: { format: "docx", title: "Trip", collection: false },
  });
  const folder = read(["export", "Book", "-f", "epub", "--style", "book"]);
  expect(folder).toMatchObject({
    output: path.join(dataDir, "Book.epub"),
    job: {
      look: "book",
      collection: true,
      parts: [
        { path: "Book/2 Two.md", label: "2 Two" },
        { path: "Book/10 Ten.md", label: "10 Ten" },
      ],
    },
  });
  if (folder?.kind !== "export") throw new Error("not an export");
  expect(readExportArgument(["x", exportArgument(folder.job)])).toEqual(
    folder.job,
  );
  // The whole Vault, without Copper's own files.
  const all = read(["export", "."], root);
  expect(all).toMatchObject({ job: { title: "Home" } });
  if (all?.kind === "export") expect(all.job.parts).toHaveLength(3);
});

it("never replaces a file without being told to", () => {
  fs.writeFileSync(path.join(dataDir, "Trip.pdf"), "mine");
  expect(() => read(["export", "Trip.md"])).toThrow(/--force/);
  expect(read(["export", "Trip.md", "--force"])).toMatchObject({
    kind: "export",
  });
  expect(() => read(["export", "a.csv"])).toThrow(/not a Markdown note/);
  expect(() => read(["export", "Trip.md", "-f", "txt"])).toThrow(/format/);
});
