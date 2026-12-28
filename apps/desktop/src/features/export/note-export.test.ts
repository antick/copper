import { beforeEach, describe, expect, it, vi } from "vitest";

const files = vi.hoisted(() => ({
  read: vi.fn(),
  binaryMetadata: vi.fn(),
  readBinary: vi.fn(),
  exportNote: vi.fn(),
}));
const flush = vi.hoisted(() => vi.fn());

vi.mock("@/lib/copper", () => ({ copper: { files } }));
vi.mock("@/lib/copper/events", () => ({ flushOpenDocuments: flush }));

import {
  clearDocumentDraft,
  documentDraftKey,
  keepDocumentDraft,
} from "@/features/editor/document-drafts";
import {
  buildNoteExport,
  exportNote,
  exportNotes,
  readNoteForExport,
  stripFrontmatter,
} from "@/features/export/note-export";

const vaultId = "a".repeat(64);

function parse(html: string) {
  return new DOMParser().parseFromString(html, "text/html");
}

beforeEach(() => {
  vi.clearAllMocks();
  flush.mockResolvedValue(undefined);
  files.binaryMetadata.mockResolvedValue({ mimeType: "image/png" });
  files.readBinary.mockResolvedValue(new Uint8Array([1, 2, 3]));
});

/** Exports the notes of a folder with their paths in it as names. */
const exportFolder = (
  vault: string,
  folder: string,
  paths: string[],
  format: "pdf" | "html",
) =>
  exportNotes(
    vault,
    folder,
    paths.map((path) => ({
      path,
      label: path.slice(folder.length + 1).replace(/\.md$/, ""),
    })),
    format,
  );

describe("note export helpers", () => {
  it("removes front matter only at the start of the note", () => {
    expect(stripFrontmatter("---\ntags: [a]\n---\n# Body\n")).toBe("# Body\n");
    expect(stripFrontmatter("Intro\n---\nnot: yaml\n---\n")).toBe(
      "Intro\n---\nnot: yaml\n---\n",
    );
  });

  it("shows wiki links as the text the editor shows", async () => {
    const doc = parse(
      await buildNoteExport(
        vaultId,
        "A.md",
        "See [[Projects/Plan.md#Goals]] and [[Other|that note]]. Not `[[code]]`.",
      ),
    );
    expect(doc.querySelector("p")?.textContent).toBe(
      "See Plan and that note. Not [[code]].",
    );
    expect(doc.querySelector("p a")).toBeNull();
  });
});

describe("buildNoteExport", () => {
  it("builds a standalone document with a title, embedded images and no scripts", async () => {
    const html = await buildNoteExport(
      vaultId,
      "Notes/Trip plan.md",
      "---\nstatus: draft\n---\nIntro $x^2$\n\n![map](../attachments/map.png)\n\n![remote](https://example.com/a.png)\n\n![gone](missing.png)\n\n<script>alert(1)</script>",
    );
    const doc = parse(html);
    expect(doc.title).toBe("Trip plan");
    expect(doc.querySelector("h1")?.textContent).toBe("Trip plan");
    expect(doc.body.textContent).not.toContain("status: draft");
    expect(doc.querySelector("script")).toBeNull();
    expect(html).not.toMatch(/<script/i);
    expect(
      doc
        .querySelector('meta[http-equiv="Content-Security-Policy"]')
        ?.getAttribute("content"),
    ).toContain("default-src 'none'");
    const images = [...doc.querySelectorAll("img")];
    expect(images.map((image) => image.getAttribute("src"))).toEqual([
      "data:image/png;base64,AQID",
      "https://example.com/a.png",
      "data:image/png;base64,AQID",
    ]);
    expect(files.readBinary).toHaveBeenCalledWith(
      vaultId,
      "attachments/map.png",
    );
    expect(doc.querySelector("[data-local]")).toBeNull();
    expect(doc.querySelector(".katex-html")).toBeNull();
    expect(doc.querySelector(".katex-mathml math")).toBeTruthy();
  });

  it("keeps task checkbox state in the exported markup", async () => {
    const doc = parse(
      await buildNoteExport(vaultId, "a.md", "- [x] done\n- [ ] open\n"),
    );
    const boxes = [...doc.querySelectorAll("input[type=checkbox]")];
    expect(boxes.map((box) => box.hasAttribute("checked"))).toEqual([
      true,
      false,
    ]);
    expect(boxes.every((box) => box.hasAttribute("disabled"))).toBe(true);
  });

  it("keeps alt text when a Vault image cannot be read", async () => {
    files.readBinary.mockRejectedValue(new Error("missing"));
    const doc = parse(
      await buildNoteExport(vaultId, "a.md", "# Heading\n\n![the map](x.png)"),
    );
    expect(doc.querySelector("img")).toBeNull();
    expect(doc.body.textContent).toContain("the map");
    // The note's own first heading is kept instead of adding the file name.
    expect(doc.querySelectorAll("h1")).toHaveLength(1);
    expect(doc.querySelector("h1")?.textContent).toBe("Heading");
  });

  it("falls back to the Vault root for images dropped into a note in a folder", async () => {
    files.readBinary.mockImplementation(
      async (_vault: string, path: string) => {
        if (path !== "attachments/drop.png") throw new Error("missing");
        return new Uint8Array([1, 2, 3]);
      },
    );
    const doc = parse(
      await buildNoteExport(
        vaultId,
        "Inbox/a.md",
        "![drop](attachments/drop.png)",
      ),
    );
    expect(doc.querySelector("img")?.getAttribute("src")).toBe(
      "data:image/png;base64,AQID",
    );
    expect(files.readBinary).toHaveBeenCalledWith(
      vaultId,
      "Inbox/attachments/drop.png",
    );
  });
});

describe("readNoteForExport", () => {
  it("exports the saved file after flushing pending edits", async () => {
    files.read.mockResolvedValue(["saved text", { hash: "h" }]);
    await expect(readNoteForExport(vaultId, "a.md")).resolves.toBe(
      "saved text",
    );
    expect(flush).toHaveBeenCalledWith(vaultId);
  });

  it("exports the recovery draft when the save cannot complete", async () => {
    const key = documentDraftKey(vaultId, "draft.md");
    keepDocumentDraft(key, { contents: "unsaved text", baseHash: "h" });
    flush.mockRejectedValue(new Error("Unsaved note drafts remain."));
    try {
      await expect(readNoteForExport(vaultId, "draft.md")).resolves.toBe(
        "unsaved text",
      );
      expect(files.read).not.toHaveBeenCalled();
    } finally {
      clearDocumentDraft(key);
    }
  });

  it("passes the format, note name and document to the native export", async () => {
    files.read.mockResolvedValue(["Body", { hash: "h" }]);
    files.exportNote.mockResolvedValue("saved");
    await expect(exportNote(vaultId, "Folder/My note.md", "pdf")).resolves.toBe(
      "saved",
    );
    expect(files.exportNote).toHaveBeenCalledWith(
      "pdf",
      "My note",
      expect.stringContaining('<h1 class="export-title">My note</h1>'),
    );
  });
});

it.each(["pdf", "html"] as const)(
  "combines selected notes in order with navigable contents for %s",
  async (format) => {
    files.read
      .mockResolvedValueOnce(["---\nsecret: top\n---\n# Same\n\n![a](pic.png)"])
      .mockResolvedValueOnce(["# Same\n\n[link](#same)"]);
    files.exportNote.mockResolvedValueOnce("saved");
    await exportFolder(
      vaultId,
      "Work",
      ["Work/One.md", "Work/More/One.md"],
      format,
    );
    expect(flush).toHaveBeenCalledTimes(1);
    expect(files.read.mock.calls).toEqual([
      [vaultId, "Work/One.md"],
      [vaultId, "Work/More/One.md"],
    ]);
    expect(files.exportNote).toHaveBeenCalledTimes(1);
    const [kind, title, html] = files.exportNote.mock.calls[0];
    expect([kind, title]).toEqual([format, "Work"]);
    const doc = parse(html);
    const links = [...doc.querySelectorAll("nav a")];
    expect(links.map((link) => link.textContent)).toEqual(["One", "More/One"]);
    expect(
      links.map(
        (link) => doc.querySelector(link.getAttribute("href") ?? "")?.tagName,
      ),
    ).toEqual(["ARTICLE", "ARTICLE"]);
    expect(doc.querySelector("#note-2-same")).toBeTruthy();
    expect(doc.querySelector("article a")?.getAttribute("href")).toBe(
      "#note-2-same",
    );
    expect(doc.body.textContent).not.toContain("secret");
    expect(files.readBinary).toHaveBeenCalledWith(vaultId, "Work/pic.png");
  },
);

it.each(["html", "pdf"] as const)(
  "treats a highlight with a color like any other in %s",
  async (format) => {
    const quote = (color: string) =>
      `> Quote\n> [p. 4](paper.pdf#page=4${color})\n`;
    const exported = async (contents: string) => {
      files.read.mockResolvedValue([contents]);
      await exportNote(vaultId, "One.md", format);
      return files.exportNote.mock.lastCall?.[2] as string;
    };
    const plain = await exported(quote(""));
    const green = await exported(quote("&color=green"));
    expect(green.replace("&amp;color=green", "")).toBe(plain);
    expect(parse(green).querySelector("blockquote")?.textContent).toContain(
      "p. 4",
    );
  },
);

it.each(["html", "pdf"] as const)(
  "resolves visible names and encoded spaces within each %s article",
  async (format) => {
    files.read.mockResolvedValue([
      "[Budget link](#Budget) [Steps](#Next%20Steps) [Second](#budget-1)\n\n## [Budget](prices.md)\n\n## Budget\n\n## Next Steps",
    ]);
    await exportFolder(vaultId, "Work", ["Work/A.md", "Work/B.md"], format);
    const doc = parse(files.exportNote.mock.calls[0][2]);
    const articles = doc.querySelectorAll("article");
    expect(articles).toHaveLength(2);
    for (const article of articles) {
      const targets = [
        ...article.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'),
      ].map((a) => doc.getElementById(decodeURIComponent(a.hash.slice(1))));
      const headings = article.querySelectorAll("h2");
      expect(targets).toEqual([headings[0], headings[2], headings[1]]);
    }
  },
);

it("keeps repeated footnote links, return links and equation anchors distinct from headings", async () => {
  files.read.mockResolvedValue([
    "See note[^a] twice[^a].\n\n## FN1\n\n## FNREF1\n\n$$x \\label{x}$$\n\nSee \\eqref{x}\n\n[^a]: Details",
  ]);
  await exportFolder(vaultId, "Work", ["Work/A.md"], "html");
  const doc = parse(files.exportNote.mock.calls[0][2]);
  const target = (a: HTMLAnchorElement) => doc.getElementById(a.hash.slice(1));
  const refs = [...doc.querySelectorAll<HTMLAnchorElement>(".footnote-ref a")];
  const back = [
    ...doc.querySelectorAll<HTMLAnchorElement>(".footnote-backref"),
  ];
  const item = doc.querySelector("li.footnote-item");
  expect(item).toBeTruthy();
  expect(doc.querySelector(".katex-block")).toBeTruthy();
  expect(refs).toHaveLength(2);
  expect(refs.map(target)).toEqual([item, item]);
  expect(back.map(target)).toEqual(refs);
  expect(
    [...doc.querySelectorAll<HTMLAnchorElement>(".equation-ref")].map(target),
  ).toEqual([doc.querySelector(".katex-block")]);
  const ids = [...doc.querySelectorAll("[id]")].map((n) => n.id);
  expect(new Set(ids).size).toBe(ids.length);
});

it.each(["html", "pdf"] as const)(
  "keeps wiki heading targets inside each %s article",
  async (format) => {
    const source = [
      "[Alias](#planbudget) [Plain](#budget) [Path](#projectsplan) [Plan](#plan) [Again](#planbudget-1)",
      "## [[Plan|Budget]]",
      "## Budget",
      "## [[Projects/Plan]]",
      "## Plan",
      "## [[Plan|Budget]]",
    ].join("\n\n");
    files.read.mockResolvedValue([source]);
    await exportFolder(vaultId, "Work", ["Work/A.md", "Work/B.md"], format);
    const doc = parse(files.exportNote.mock.calls[0][2]);
    const articles = doc.querySelectorAll("article");
    expect(articles).toHaveLength(2);
    for (const article of articles) {
      const headings = [...article.querySelectorAll("h2")];
      expect(headings.map((h) => h.textContent)).toEqual([
        "Budget",
        "Budget",
        "Plan",
        "Plan",
        "Budget",
      ]);
      const links = [
        ...article.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'),
      ];
      expect(links).toHaveLength(headings.length);
      for (const [i, link] of links.entries()) {
        expect(doc.getElementById(link.hash.slice(1))).toBe(headings[i]);
      }
    }
  },
);

it("keeps visible-name links on the original standalone heading after shortening an alias", async () => {
  const doc = parse(
    await buildNoteExport(
      vaultId,
      "A.md",
      "[Go](#Budget)\n\n## [[Plan|Budget]]\n\n## Budget",
    ),
  );
  const href = doc.querySelector("a")?.hash;
  expect(href).toBe("#budget");
  expect(doc.getElementById("budget")).toBe(doc.querySelectorAll("h2")[1]);
});
