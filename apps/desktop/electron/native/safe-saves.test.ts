import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EditorState } from "@codemirror/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atomicWrite } from "./atomic-write";
import { guessEncoding } from "./files/encoding";
import {
  convertToUtf8,
  moveToVaultTrash,
  readText,
  renamePath,
  saveFile,
} from "./files/service";
import { indexVault } from "./index/indexer";
import { changeNoteTodo, listNoteTodos } from "./note-todos";
import {
  keepVersion,
  listVersions,
  moveVersions,
  versionBytes,
} from "./note-versions";

let root = "";
beforeEach(() => {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "copper-saves-")),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});
const at = (name: string) => path.join(root, name);
const mode = (name: string) => fs.statSync(at(name)).mode & 0o777;

/** Opens a note as the editor does, changes it, and saves it. */
function edit(name: string, change: (text: string) => string) {
  const [text, revision] = readText(root, name);
  const state = EditorState.create({ doc: text });
  const next = change(state.doc.toString());
  const { state: after } = state.update({
    changes: { from: 0, to: state.doc.length, insert: next },
  });
  return saveFile(root, name, after.doc.toString(), revision.hash);
}

describe.skipIf(process.platform === "win32")("permissions", () => {
  it.each([0o644, 0o664, 0o600, 0o755])("keeps %o when saving", (wanted) => {
    fs.writeFileSync(at("a.md"), "one");
    fs.chmodSync(at("a.md"), wanted);
    edit("a.md", () => "two");
    expect(mode("a.md")).toBe(wanted);
    expect(fs.readFileSync(at("a.md"), "utf8")).toBe("two");
  });

  it("gives a new note the permissions other apps give it", () => {
    fs.writeFileSync(at("other.md"), "");
    atomicWrite(at("new.md"), "text");
    expect(mode("new.md")).toBe(mode("other.md"));
  });

  it("writes through a link and leaves the link in place", () => {
    fs.writeFileSync(at("real.md"), "one");
    fs.symlinkSync(at("real.md"), at("link.md"));
    atomicWrite(at("link.md"), "two");
    expect(fs.lstatSync(at("link.md")).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(at("real.md"), "utf8")).toBe("two");
  });
});

/** Notes as other apps write them. Only what is edited may change. */
const SAMPLES: Record<string, string> = {
  unix: "# Title\n\nText\n",
  "no last line ending": "# Title\n\nText",
  windows: "# Title\r\n\r\n- one\r\n- two\r\n",
  "windows, no last line ending": "one\r\ntwo",
  "old mac": "one\rtwo\rthree",
  mark: "\uFEFF---\ntitle: A\n---\nText\n",
  "windows with a mark": "\uFEFFone\r\ntwo\r\n",
  mixed: "one\r\ntwo\nthree\r\nfour\nfive\r\n",
  "trailing spaces": "line  \nnext\t\n\n\n",
  tabs: "\t- a\n\t\t- b\n",
  properties: "---\r\ntags: [a, b]\r\n# note\r\n---\r\n\r\nText\r\n",
  "odd letters": "e\u0301 \u200B \u2028 \u00A0 👩‍👩‍👧 مرحبا\n",
  table: "| a | b |\n|---|:-:|\n| 1 |  |\n",
  empty: "",
};

describe("saving a note", () => {
  it.each(Object.entries(SAMPLES))(
    "changes no other byte: %s",
    (_name, source) => {
      fs.writeFileSync(at("a.md"), source);
      edit("a.md", (text) => text);
      expect(fs.readFileSync(at("a.md"), "utf8")).toBe(source);
      // Typing at the start and at the end must leave the rest alone.
      edit("a.md", (text) => `new${text}`);
      const mark = source.startsWith("\uFEFF") ? "\uFEFF" : "";
      expect(fs.readFileSync(at("a.md"), "utf8")).toBe(
        `${mark}new${source.slice(mark.length)}`,
      );
    },
  );

  it("gives new lines the ending of the file", () => {
    fs.writeFileSync(at("a.md"), "one\r\ntwo\r\n");
    const saved = edit("a.md", (text) => text.replace("two", "two\nthree"));
    expect(fs.readFileSync(at("a.md"), "utf8")).toBe("one\r\ntwo\r\nthree\r\n");
    expect(readText(root, "a.md")[1].hash).toBe(saved.hash);
  });

  it("keeps the ending of each unchanged line in a mixed file", () => {
    fs.writeFileSync(at("a.md"), SAMPLES.mixed);
    edit("a.md", (text) => text.replace("three", "3\n3b"));
    expect(fs.readFileSync(at("a.md"), "utf8")).toBe(
      "one\r\ntwo\n3\r\n3b\r\nfour\nfive\r\n",
    );
  });
});

it("checks a to-do in a note with Windows line endings", () => {
  fs.writeFileSync(at("a.md"), "# A\r\n- [ ] Call\r\nText\r\n");
  const db = at("index.sqlite");
  indexVault(db, root);
  const [todo] = listNoteTodos(db);
  expect(todo.raw).toBe("- [ ] Call");
  const [text] = changeNoteTodo(root, todo, { done: true });
  expect(text).toBe("# A\n- [x] Call\nText\n");
  expect(fs.readFileSync(at("a.md"), "utf8")).toBe(
    "# A\r\n- [x] Call\r\nText\r\n",
  );
});

describe("names that differ in letter case", () => {
  it("still refuses to replace another file", () => {
    fs.writeFileSync(at("plan.md"), "a");
    fs.writeFileSync(at("Other.md"), "b");
    expect(() => renamePath(root, "plan.md", "Other.md")).toThrow(
      "Destination already exists",
    );
  });

  it("renames when both names lead to one file", () => {
    fs.writeFileSync(at("plan.md"), "a");
    // A disk that ignores letter case finds the file under either name.
    const plain = (file: fs.PathLike) =>
      String(file).replace(/Plan\.md$/, "plan.md");
    const { lstatSync } = fs;
    const native = fs.realpathSync.native;
    vi.spyOn(fs, "lstatSync").mockImplementation(((
      file: fs.PathLike,
      options?: fs.StatSyncOptions,
    ) => lstatSync(plain(file), options)) as typeof fs.lstatSync);
    vi.spyOn(fs.realpathSync, "native").mockImplementation(((
      file: fs.PathLike,
    ) => native(plain(file))) as typeof native);
    expect(renamePath(root, "plan.md", "Plan.md")).toBe("Plan.md");
    vi.restoreAllMocks();
    expect(fs.readdirSync(root)).toEqual(["Plan.md"]);
  });
});

describe("other text encodings", () => {
  const windows1252 = Buffer.from(
    "Caf\xe9 r\xe9sum\xe9 \x96 na\xefve",
    "latin1",
  );
  it("reads the file, names the encoding and refuses to save over it", () => {
    fs.writeFileSync(at("a.txt"), windows1252);
    const [text, revision] = readText(root, "a.txt");
    expect(text).toBe("Café résumé – naïve");
    expect(revision.encoding).toBe("windows-1252");
    expect(() => saveFile(root, "a.txt", "x", revision.hash)).toThrow("UTF-8");
    expect(fs.readFileSync(at("a.txt")).equals(windows1252)).toBe(true);
  });

  it("converts on request and then allows changes", () => {
    fs.writeFileSync(at("a.txt"), windows1252);
    const [, revision] = readText(root, "a.txt");
    const saved = convertToUtf8(root, "a.txt", "windows-1252", revision.hash);
    expect(fs.readFileSync(at("a.txt"), "utf8")).toBe("Café résumé – naïve");
    expect(saveFile(root, "a.txt", "ok", saved.hash).size).toBe(2);
  });

  it("does not convert a file that changed meanwhile", () => {
    fs.writeFileSync(at("a.txt"), windows1252);
    expect(() =>
      convertToUtf8(root, "a.txt", "windows-1252", "0".repeat(64)),
    ).toThrow("changed");
  });

  it.each([
    ["utf-16le", [0xff, 0xfe, 0x41, 0]],
    // こんにちは、世界 in Shift JIS
    [
      "shift_jis",
      [
        0x82, 0xb1, 0x82, 0xf1, 0x82, 0xc9, 0x82, 0xbf, 0x82, 0xcd, 0x81, 0x41,
        0x90, 0xa2, 0x8a, 0x45,
      ],
    ],
    // 안녕하세요 in EUC-KR
    ["euc-kr", [0xbe, 0xc8, 0xb3, 0xe7, 0xc7, 0xcf, 0xbc, 0xbc, 0xbf, 0xe4]],
    // 我们今天讨论项目 in GB 18030
    [
      "gb18030",
      [
        0xce, 0xd2, 0xc3, 0xc7, 0xbd, 0xf1, 0xcc, 0xec, 0xcc, 0xd6, 0xc2, 0xdb,
        0xcf, 0xee, 0xc4, 0xbf,
      ],
    ],
    // Привет, как дела in Windows-1251
    [
      "windows-1251",
      [
        0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2, 0x2c, 0x20, 0xea, 0xe0, 0xea, 0x20,
        0xe4, 0xe5, 0xeb, 0xe0,
      ],
    ],
  ])("guesses %s", (encoding, bytes) => {
    expect(guessEncoding(Buffer.from(bytes))).toBe(encoding);
  });
});

describe("kept versions", () => {
  const MINUTE = 60_000;
  const text = (words: string) => Buffer.from(words);
  const file = () => at("data/versions.sqlite");

  it("keeps the text from before each stretch of writing", () => {
    expect(keepVersion(file(), "a.md", text("one"), "one two", 0)).toBe(true);
    expect(
      keepVersion(file(), "a.md", text("one two"), "one two three", MINUTE),
    ).toBe(false);
    expect(
      keepVersion(file(), "a.md", text("later"), "later on", 10 * MINUTE),
    ).toBe(true);
    const versions = listVersions(file(), "a.md");
    expect(versions.map(({ saved }) => saved)).toEqual([10 * MINUTE, 0]);
    expect(versionBytes(file(), "a.md", versions[1].id).toString()).toBe("one");
  });

  it("keeps one at once when most of a note is removed", () => {
    keepVersion(file(), "a.md", text("one"), "one two", 0);
    expect(
      keepVersion(file(), "a.md", text("a long text here"), "a", 1_000),
    ).toBe(true);
  });

  it("keeps the last fifty of a note", () => {
    for (let at = 0; at < 55; at++)
      keepVersion(file(), "a.md", text(`text ${at}`), "next", at * 10 * MINUTE);
    const versions = listVersions(file(), "a.md");
    expect(versions).toHaveLength(50);
    expect(versionBytes(file(), "a.md", versions[0].id).toString()).toBe(
      "text 54",
    );
  });

  it("follows a renamed folder and leaves similar names alone", () => {
    keepVersion(file(), "Work/a.md", text("a"), "b", 0);
    keepVersion(file(), "Workshop/a.md", text("a"), "b", 0);
    moveVersions(file(), "Work", "Old/Work");
    expect(listVersions(file(), "Old/Work/a.md")).toHaveLength(1);
    expect(listVersions(file(), "Workshop/a.md")).toHaveLength(1);
    expect(listVersions(file(), "Work/a.md")).toEqual([]);
    keepVersion(file(), "📁 Trips 🚲/a.md", text("a"), "b", 0);
    moveVersions(file(), "📁 Trips 🚲", "🚲");
    expect(listVersions(file(), "🚲/a.md")).toHaveLength(1);
    moveVersions(file(), "🚲/a.md", "b.md");
    expect(listVersions(file(), "b.md")).toHaveLength(1);
  });
});

it("numbers items in the Vault's own Trash instead of replacing one", () => {
  for (const words of ["first", "second"]) {
    fs.mkdirSync(at("Work"), { recursive: true });
    fs.writeFileSync(at("Work/a.md"), words);
    moveToVaultTrash(root, at("Work/a.md"));
  }
  expect(fs.readFileSync(at(".trash/Work/a.md"), "utf8")).toBe("first");
  expect(fs.readFileSync(at(".trash/Work/a 2.md"), "utf8")).toBe("second");
});
