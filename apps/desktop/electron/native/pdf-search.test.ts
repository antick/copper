import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openIndex } from "./index/db";
import {
  indexFilePath,
  indexSavedFile,
  indexVault,
  rebuildIndex,
  removeIndexedPath,
} from "./index/indexer";
import { readWaitingPdfs } from "./index/pdf-index";
import { type PdfTextReader, pdfTextReader } from "./index/pdf-text";
import { testPdf } from "./index/test-pdf";
import { searchPassages } from "./passage-search";

const protectedPdf = path.resolve(
  import.meta.dirname,
  "../../tests/fixtures/library/protected.pdf",
);
let dir: string;
let root: string;
let db: string;
let reader: PdfTextReader;

const write = (name: string, contents: string | Buffer) => {
  fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  fs.writeFileSync(path.join(root, name), contents);
};
const search = (
  query: string,
  ...rest: Parameters<typeof searchPassages> extends [
    string,
    string,
    ...infer Rest,
  ]
    ? Rest
    : never
) => searchPassages(db, query, ...rest);
const paths = async (...args: Parameters<typeof search>) =>
  (await search(...args)).map((hit) => hit.path);
const read = () => readWaitingPdfs(db, root, reader);
const state = (name: string) => {
  const index = openIndex(db);
  try {
    return index
      .prepare("SELECT state, pages FROM pdf_files WHERE path = ?")
      .get(name);
  } finally {
    index.close();
  }
};

const guide = testPdf([
  ["The first walk records firm ground."],
  [
    "A page about the head-",
    "land and sand. But the headland is",
    "hidden by haze. The end.",
  ],
  ["Haze alone here."],
]);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-pdfs-"));
  root = path.join(dir, "v");
  db = path.join(dir, "index.db");
  reader = pdfTextReader();
  write("Library/guide.pdf", guide);
  write("Walk.md", "# Walk\n\nSaw the headland, no haze.\n");
});
afterEach(() => {
  reader.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("text of PDFs", () => {
  it("finds words on one page and names it", async () => {
    expect(indexVault(db, root)).toBe(1);
    // The notes are there before any PDF is read.
    expect(await paths("headland haze")).toEqual(["Walk.md"]);
    expect(state("Library/guide.pdf")).toEqual({
      state: "waiting",
      pages: null,
    });
    expect(await read()).toBe(true);
    expect(state("Library/guide.pdf")).toEqual({ state: "read", pages: 3 });
    const [, pdf, ...others] = await search("headland haze");
    expect(others).toEqual([]);
    expect(pdf).toMatchObject({
      path: "Library/guide.pdf",
      title: "guide",
      kind: "pdf",
      total: 1,
      passages: [
        {
          page: 2,
          text: "But the headland is hidden by haze.",
          match: "headland",
        },
      ],
    });
    expect(
      (await search("haze"))
        .find(({ kind }) => kind === "pdf")
        ?.passages.map(({ page }) => page),
    ).toEqual([2, 3]);
  });

  it("finds phrases, exact text and expressions", async () => {
    indexVault(db, root);
    await read();
    expect(await paths('"hidden by haze"')).toEqual(["Library/guide.pdf"]);
    const [exact] = await search("Haze alone", { matchCase: true });
    expect(exact).toMatchObject({ kind: "pdf", passages: [{ page: 3 }] });
    expect(await paths("haze alone", { matchCase: true })).toEqual([]);
    expect(await paths("hid+en by", { pattern: true })).toEqual([
      "Library/guide.pdf",
    ]);
    // Signs that LIKE knows are only text here.
    expect(await paths("h_ze", { wholeWord: true })).toEqual([]);
  });

  it("knows folders, names, hidden folders and Archive", async () => {
    write("Archive/old.pdf", testPdf([["haze of old"]]));
    write("Secret/plan.pdf", testPdf([["haze of secrets"]]));
    indexVault(db, root);
    await read();
    const none = {};
    expect(await paths("haze folder:Library")).toEqual(["Library/guide.pdf"]);
    expect(await paths("haze -folder:Library")).toEqual([
      "Walk.md",
      "Secret/plan.pdf",
    ]);
    expect(await paths("haze", none, { hidden: ["Secret"] })).toEqual([
      "Walk.md",
      "Library/guide.pdf",
    ]);
    expect(await paths("haze", { archive: true })).toEqual(["Archive/old.pdf"]);
    expect(await paths("haze -secrets")).not.toContain("Secret/plan.pdf");
    expect(await paths("haze has:todo")).toEqual([]);
    expect(await paths("guide")).toEqual(["Library/guide.pdf"]);
    expect(await paths("haze", { path: "Library/guide.pdf" })).toEqual([
      "Library/guide.pdf",
    ]);
  });

  it("uses the tags and properties of the companion note", async () => {
    write(
      "Library/guide.md",
      '---\ntype: library-item\nsource: "Library/guide.pdf"\ntags: [coast]\nstatus: open\n---\n\nMy notes.\n',
    );
    indexVault(db, root);
    await read();
    expect(await paths("haze tag:coast")).toEqual(["Library/guide.pdf"]);
    expect(await paths("haze prop:status=open")).toEqual(["Library/guide.pdf"]);
    expect(await paths("haze -tag:coast")).toEqual(["Walk.md"]);
    expect(await paths("haze tag:other")).toEqual([]);
  });

  it("follows a PDF that is changed, moved or deleted", async () => {
    indexVault(db, root);
    await read();
    write("Library/guide.pdf", testPdf([["Only gardens now."]]));
    indexFilePath(db, root, "Library/guide.pdf");
    expect(await paths("hidden")).toEqual([]);
    await read();
    expect(await paths("gardens")).toEqual(["Library/guide.pdf"]);

    fs.renameSync(
      path.join(root, "Library/guide.pdf"),
      path.join(root, "beds.pdf"),
    );
    indexSavedFile(db, root, "beds.pdf", "Library/guide.pdf");
    await read();
    expect(await paths("gardens")).toEqual(["beds.pdf"]);

    fs.rmSync(path.join(root, "beds.pdf"));
    removeIndexedPath(db, "beds.pdf");
    expect(await paths("gardens")).toEqual([]);
    const index = openIndex(db);
    expect(index.prepare("SELECT count(*) FROM pdf_pages").pluck().get()).toBe(
      0,
    );
    index.close();
  });

  it("finds a deleted PDF during a scan", async () => {
    indexVault(db, root);
    await read();
    fs.rmSync(path.join(root, "Library/guide.pdf"));
    indexVault(db, root);
    expect(await paths("hidden")).toEqual([]);
  });

  it("lists damaged and protected PDFs by name and reads them once", async () => {
    write("damaged.pdf", "%PDF-1.4\nnothing");
    fs.copyFileSync(protectedPdf, path.join(root, "locked.pdf"));
    indexVault(db, root);
    const asked = vi.spyOn(reader, "read");
    expect(await read()).toBe(true);
    expect(asked).toHaveBeenCalledTimes(3);
    expect(state("damaged.pdf")).toMatchObject({ state: "unreadable" });
    expect(state("locked.pdf")).toMatchObject({ state: "unreadable" });
    expect(await search("locked")).toMatchObject([
      { path: "locked.pdf", kind: "pdf", passages: [], total: 0 },
    ]);
    expect(await paths("headland")).toEqual(["Walk.md", "Library/guide.pdf"]);

    indexVault(db, root);
    await read();
    expect(asked).toHaveBeenCalledTimes(3);
    write("damaged.pdf", testPdf([["Now it works."]]));
    indexVault(db, root);
    await read();
    expect(asked).toHaveBeenCalledTimes(4);
    expect(await paths("works")).toEqual(["damaged.pdf"]);
  });

  it("keeps what was read when a PDF has too many pages or takes too long", async () => {
    write(
      "long.pdf",
      testPdf(Array.from({ length: 60 }, (_, at) => [`leaf ${at + 1}`])),
    );
    indexVault(db, root);
    reader = pdfTextReader({ maxPages: 25 });
    await read();
    const long = async () =>
      (await search("leaf", { path: "long.pdf" })).at(0)?.total;
    expect(await long()).toBe(25);
    expect(state("long.pdf")).toEqual({ state: "read", pages: 60 });

    const stuck = pdfTextReader({ timeMs: 0 });
    write("slow.pdf", guide);
    indexVault(db, root);
    await readWaitingPdfs(db, root, stuck);
    expect(state("slow.pdf")).toMatchObject({ state: "unreadable" });
  });

  it("drops the pages of a PDF that changes while it is read", async () => {
    indexVault(db, root);
    const pages = [{ page: 1, text: "stale words" }];
    let kept: boolean | undefined;
    let once = false;
    await readWaitingPdfs(db, root, {
      stop: () => undefined,
      read: async (_file, _opened, onPages) => {
        if (once) return true;
        once = true;
        write("Library/guide.pdf", testPdf([["new"]]));
        indexFilePath(db, root, "Library/guide.pdf");
        kept = onPages(pages);
        return true;
      },
    });
    expect(kept).toBe(false);
    expect(await paths("stale")).toEqual([]);
  });

  it("adds nothing to another file when the index is built again meanwhile", async () => {
    write("Library/other.pdf", testPdf([["other harbors"]]));
    indexVault(db, root);
    removeIndexedPath(db, "Library/other.pdf");
    let once = false;
    await readWaitingPdfs(db, root, {
      stop: () => undefined,
      read: async (_file, _opened, onPages) => {
        if (once) return true;
        once = true;
        expect(onPages([{ page: 1, text: "early words" }])).toBe(true);
        // The numbers of the files start again, and the first page is gone.
        rebuildIndex(db, root);
        expect(onPages([{ page: 2, text: "late words" }])).toBe(false);
        return true;
      },
    });
    expect(await paths("late")).toEqual([]);
  });

  it("knows forms of a word that only a PDF has", async () => {
    write("Library/guide.pdf", testPdf([["A long study of tides"]]));
    indexVault(db, root);
    await read();
    expect(await paths("studies")).toEqual(["Library/guide.pdf"]);
  });

  it("finds words that a line end breaks in a language without spaces", async () => {
    write(
      "Library/guide.pdf",
      testPdf([
        [
          "植物需要充足的阳",
          "光和水分。",
          "カー",
          "テンを開ける",
          "한국",
          "사람",
        ],
        ["安装PDF", "文件之前。在2024", "年发布。使用Python开发。"],
      ]),
    );
    indexVault(db, root);
    await read();
    for (const word of [
      "阳光",
      "充足的阳光",
      "カーテン",
      "PDF文件",
      "2024年",
    ]) {
      expect(await paths(word), word).toEqual(["Library/guide.pdf"]);
      expect(await paths(word, { matchCase: true }), word).toEqual([
        "Library/guide.pdf",
      ]);
    }
    // Words of another language stand in the text without a space.
    for (const [word, match] of [
      ["Python开发", "Python开发"],
      ["Python", "Python"],
      ["2024", "2024"],
    ]) {
      const [mixed] = await search(word);
      expect(mixed.passages[0], word).toMatchObject({ page: 2, match });
    }
    // Korean has spaces between its words.
    expect(await paths("한국 사람", { matchCase: true })).toHaveLength(1);
    expect(await paths("한국사람", { matchCase: true })).toEqual([]);
  });

  it("finds text after an abbreviation and shows its sentence", async () => {
    write(
      "Library/guide.pdf",
      testPdf([
        ["The start."],
        ["As shown in Fig. 3 the leaf grows. Ask Dr. Smith about it."],
      ]),
    );
    indexVault(db, root);
    await read();
    for (const [query, options] of [
      ["Fig. 3", { matchCase: true }],
      ["Dr. Smith", { wholeWord: true }],
      ["Dr\\. S\\w+", { pattern: true }],
      ['"Dr. Smith"', {}],
    ] as const) {
      const [found] = await search(query, options);
      expect(found?.passages, query).toHaveLength(1);
      expect(found.passages[0], query).toMatchObject({ page: 2 });
      expect(found.passages[0].match, query).toMatch(/^(Fig. 3|Dr. Smith)$/);
    }
    // Text in one sentence is still shown with that sentence only.
    const [grows] = await search("leaf grows", { matchCase: true });
    expect(grows.passages[0].text).toBe("3 the leaf grows.");
    expect(await search("fig. 3", { matchCase: true })).toEqual([]);
  });

  it("keeps the matches in sentences when whole pages take too long", async () => {
    indexVault(db, root);
    await read();
    const index = openIndex(db);
    const { id } = index.prepare("SELECT id FROM pdf_files").get() as {
      id: number;
    };
    const add = index.prepare(
      "INSERT INTO pdf_pages (file_id, page, body) VALUES (?, ?, ?)",
    );
    const line = "Water moves through the soil and the leaf grows slowly.\n";
    index.transaction(() => {
      for (let page = 10; page < 2_010; page += 1)
        add.run(id, page, line.repeat(60));
    })();
    index.close();
    const [found] = await search(".*firm ground", { pattern: true });
    expect(found?.passages).toMatchObject([{ page: 1 }]);
  });

  it("says when an exact search did not look at every PDF", async () => {
    indexVault(db, root);
    await read();
    const leftOut = vi.fn();
    await searchPassages(db, "haze", { pattern: true }, {}, leftOut);
    expect(leftOut).not.toHaveBeenCalled();
    const index = openIndex(db);
    index
      .prepare("UPDATE pdf_pages SET body = ? WHERE page = 1")
      .run("x".repeat(20_000_001));
    index.close();
    await searchPassages(db, "haze", { pattern: true }, {}, leftOut);
    expect(leftOut).toHaveBeenCalledTimes(1);
  });

  it("says when words on too many pages hide an exact match", async () => {
    indexVault(db, root);
    await read();
    const index = openIndex(db);
    const { id } = index.prepare("SELECT id FROM pdf_files").get() as {
      id: number;
    };
    const add = index.prepare(
      "INSERT INTO pdf_pages (file_id, page, body) VALUES (?, ?, ?)",
    );
    index.transaction(() => {
      for (let page = 10; page < 5_009; page += 1) add.run(id, page, "with");
      add.run(id, 6_000, "IT");
    })();
    const leftOut = vi.fn();
    const find = () =>
      searchPassages(db, "IT", { matchCase: true }, {}, leftOut);
    // Exactly as many pages as are read.
    expect(await find()).toHaveLength(1);
    expect(leftOut).not.toHaveBeenCalled();
    add.run(id, 9, "with");
    index.close();
    await find();
    expect(leftOut).toHaveBeenCalledTimes(1);
  });

  it("does not collect listeners on the worker", async () => {
    const warned = vi.fn();
    process.on("warning", warned);
    for (let count = 0; count < 12; count += 1)
      write(`Many/${count}.pdf`, testPdf([[`word${count}`]]));
    indexVault(db, root);
    await read();
    await new Promise((resolve) => setImmediate(resolve));
    process.off("warning", warned);
    expect(warned).not.toHaveBeenCalled();
  });

  it("starts a PDF again when Copper ended in the middle of it", async () => {
    indexVault(db, root);
    const stop = new AbortController();
    await readWaitingPdfs(
      db,
      root,
      {
        stop: () => undefined,
        read: async (_file, _opened, onPages) => {
          onPages([{ page: 1, text: "half" }]);
          stop.abort();
          return true;
        },
      },
      stop.signal,
    );
    expect(await paths("half")).toEqual(["Library/guide.pdf"]);
    await read();
    expect(await paths("half")).toEqual([]);
    expect(await paths("hidden")).toEqual(["Library/guide.pdf"]);
  });
});
