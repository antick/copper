import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { byteRange, mediaResponse } from "../../main/media";
import { indexVault } from "../index/indexer";
import { renameWithLinks } from "../rename";
import { fileFacts, runsAsProgram } from "./other-apps";
import { duplicateFile, readFile } from "./service";
import { type FileTreeNode, scanTree } from "./tree";

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "copper-files-"));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function put(name: string, contents: string | Buffer = "x") {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}
function names(node: FileTreeNode): string[] {
  return (node.children ?? []).flatMap((child) =>
    child.children ? names(child) : [`${child.path}:${child.fileKind}`],
  );
}

it("lists files of every kind, and the unknown ones only when asked", () => {
  put("song.mp3");
  put("film.mp4");
  put("old.zip");
  put("draw.excalidraw.md");
  put("icon.svg", "<svg/>");
  const known = [
    "draw.excalidraw.md:sketch",
    "film.mp4:video",
    "icon.svg:image",
    "song.mp3:audio",
  ];
  expect(names(scanTree(root))).toEqual(known);
  expect(names(scanTree(root, { everyFile: true })).sort()).toEqual(
    [...known, "old.zip:other"].sort(),
  );
});

it("follows .gitignore files in nested folders", () => {
  put(".gitignore", "build/\n*.log\n!keep.log\n");
  put("build/a.md");
  put("notes/a.md");
  put("notes/b.log");
  put("notes/keep.log");
  put("notes/.gitignore", "/a.md\n");
  put("notes/deep/a.md");
  expect(names(scanTree(root, { gitignore: true }))).toEqual([
    "notes/deep/a.md:markdown",
    "notes/keep.log:text",
  ]);
  expect(names(scanTree(root))).toHaveLength(5);
});

it("duplicates a file under a free name and keeps its bytes", () => {
  put("a/Plan.md", "one\r\n");
  put("a/Draw.excalidraw.md");
  expect(duplicateFile(root, "a/Plan.md")).toBe("a/Plan copy.md");
  expect(duplicateFile(root, "a/Plan.md")).toBe("a/Plan copy 2.md");
  expect(duplicateFile(root, "a/Draw.excalidraw.md")).toBe(
    "a/Draw copy.excalidraw.md",
  );
  expect(fs.readFileSync(path.join(root, "a/Plan copy.md"), "utf8")).toBe(
    "one\r\n",
  );
  expect(() => duplicateFile(root, "../x")).toThrow();
  expect(() => duplicateFile(root, "missing.md")).toThrow(/does not exist/);
});

it("does not open files that the system would run", () => {
  put("paper.docx");
  put("setup.EXE");
  put("run", "#!/bin/sh\necho hi");
  put("plain", "text");
  fs.chmodSync(path.join(root, "run"), 0o755);
  const runs = (name: string) => runsAsProgram(path.join(root, name), "linux");
  expect(runs("paper.docx")).toBe(false);
  expect(runs("plain")).toBe(false);
  expect(runs("setup.EXE")).toBe(true);
  expect(runs("run")).toBe(true);
  const marked = (name: string, contents: string | Buffer) => {
    put(name, contents);
    fs.chmodSync(path.join(root, name), 0o755);
    return runsAsProgram(path.join(root, name), "darwin");
  };
  // A Mac program for two kinds of computer, and a script without a first line.
  const universal = Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2]);
  expect(marked("Invoice", universal)).toBe(true);
  expect(marked("Invoice.pdf", universal)).toBe(true);
  expect(marked("Letter", "echo hi")).toBe(true);
  // Some drives mark every file as a program.
  expect(marked("Report.docx", "PK")).toBe(false);
  expect(marked("Report.pdf", "%PDF")).toBe(false);
  for (const name of [
    "a.terminal",
    "a.application",
    "a.chm",
    "a.scf",
    "a.py",
  ]) {
    put(name);
    expect(runsAsProgram(path.join(root, name), "win32"), name).toBe(true);
  }
  fs.symlinkSync(path.join(root, "setup.EXE"), path.join(root, "letter.pdf"));
  expect(runs("letter.pdf")).toBe(true);
  expect(fileFacts(root, "plain")).toMatchObject({ size: 4 });
  expect(() => fileFacts(root, "../etc")).toThrow();
});

it("answers with parts of sound and video, and with nothing else", async () => {
  put("song.mp3", "0123456789");
  put("note.md", "secret");
  const file = path.join(root, "song.mp3");
  const whole = mediaResponse(file, null);
  expect(whole.status).toBe(200);
  expect(await whole.text()).toBe("0123456789");
  const part = mediaResponse(file, "bytes=2-4");
  expect(part.status).toBe(206);
  expect(part.headers.get("content-range")).toBe("bytes 2-4/10");
  expect(await part.text()).toBe("234");
  expect(mediaResponse(file, "bytes=50-").status).toBe(416);
  expect(mediaResponse(path.join(root, "note.md"), null).status).toBe(404);
  expect(byteRange("bytes=-3", 10)).toEqual({ start: 7, end: 9 });
  expect(byteRange("bytes=0-99", 10)).toEqual({ start: 0, end: 9 });
});

it("keeps embeds of files when a file moves or gets a new name", () => {
  const db = path.join(root, ".index.db");
  put("song.mp3");
  put("a.md", "![[song.mp3]] and ![[media/film.mp4]]\n\n`![[song.mp3]]`\n");
  put("media/film.mp4");
  indexVault(db, root);
  expect(renameWithLinks(root, db, "song.mp3", "tune.mp3").updated).toEqual([
    "a.md",
  ]);
  renameWithLinks(root, db, "media", "clips");
  expect(readFile(root, "a.md")[0]).toBe(
    "![[tune.mp3]] and ![[clips/film.mp4]]\n\n`![[song.mp3]]`\n",
  );
});
