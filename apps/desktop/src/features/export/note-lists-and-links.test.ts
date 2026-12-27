import { strFromU8, unzipSync } from "fflate";
import { expect, it, vi } from "vitest";
import { buildNoteExport, exportAs } from "@/features/export/note-export";

const todo = (path: string, line: number, text: string, done = false) => ({
  path,
  line,
  text,
  done,
});
const site = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => "Site"));
const book = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => "saved"));
const LINKS = `# Top

[Sharp](C%23%20notes.md) [Sharp part](C%23%20notes.md#a) [[Beta|wiki]] [[Beta#second Part!|wiki part]] [path part](Beta.md#second-part) [[Beta#^said]]
[gone](Gone.md) [file](files/a.pdf) [[Gone|lost]] [nowhere](#nowhere)
[top](#top) [web](https://a.org/b.md) [mail](mailto:a@b.org) note[^1]

[^1]: Foot
`;
const FILES = vi.hoisted<Record<string, string>>(() => ({
  "In/A.md": "![[Shown]]\n\n[mine](C.md)\n",
  "Out/Shown.md":
    "[beside](C.md) [[Beta]] [lost](D.md) ![[Deep]]\n\n![[Deep]]\n",
  "Out/More/Deep.md": "[up](../C.md)\n",
}));
FILES["A.md"] = LINKS;
FILES["Beta.md"] = "# Beta\n\n## Second *part*!\n\nText ^said";
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      read: async (_vault: string, path: string) => [FILES[path] ?? "Text", {}],
      tree: async () => ({ children: [] }),
      exportSite: site,
      exportFile: book,
    },
    search: {
      notes: async () => [
        { path: "Beta.md", title: "Beta" },
        { path: "Out/Shown.md", title: "Shown" },
        { path: "Out/More/Deep.md", title: "Deep" },
      ],
      records: async () =>
        ["Me.md", "B.md", "A.md"].map((path) => ({ path, title: path })),
    },
    noteTodos: {
      list: async () => [
        todo("A.md", 1, "Alpha open"),
        todo("A.md", 2, "Alpha done", true),
        todo("B.md", 1, "Beta open"),
        todo("Me.md", 1, "Own open"),
        todo("Other.md", 1, "Other open"),
      ],
    },
  },
}));

const exported = async (query: string) => {
  const html = await buildNoteExport(
    "v",
    "Me.md",
    `\`\`\`query\n${query}\nshow: todos\n\`\`\``,
  );
  const page = new DOMParser().parseFromString(html, "text/html");
  return [...page.querySelectorAll("li")].map((item) =>
    item.textContent?.trim(),
  );
};

it("exports the to-dos that the list shows", async () => {
  expect(await exported("has:todo OR has:done")).toEqual([
    "Beta open",
    "Alpha open",
    "Alpha done",
  ]);
  expect(await exported("has:todo")).toEqual(["Beta open", "Alpha open"]);
  expect(await exported("has:done")).toEqual(["Alpha done"]);
});

const links = (html: string) =>
  [
    ...new DOMParser()
      .parseFromString(html, "text/html")
      .querySelectorAll("article a"),
  ].map((link) => [link.textContent, link.getAttribute("href")]);
const PARTS = ["A.md", "C# notes.md", "Beta.md"].map((path) => ({
  path,
  label: path,
}));
const kept = (page: string, other: string) => [
  ["Sharp", page],
  ["Sharp part", page],
  ["wiki", other],
  ["wiki part", `${other}#second-part`],
  ["path part", `${other}#second-part`],
  ["Beta", `${other}#said`],
  ["top", "#top"],
  ["web", "https://a.org/b.md"],
  ["mail", "mailto:a@b.org"],
  ["[1]", "#fn1"],
  ["↩︎", "#fnref1"],
];

it("links the pages of a website and leaves other links as text", async () => {
  await exportAs("v", "Site", PARTS, { format: "site", look: "page" });
  const pages = site.mock.calls[0]?.[1] as { path: string; html: string }[];
  const html = pages.find(({ path }) => path === "A.html")?.html ?? "";
  expect(links(html)).toEqual(kept("C-notes.html", "Beta.html"));
  expect(html).toMatch(/gone file lost nowhere/);
});

it("links the chapters of a book and leaves other links as text", async () => {
  await exportAs("v", "Book", PARTS, { format: "epub", look: "book" });
  const files = unzipSync(
    Uint8Array.from(atob(String(book.mock.calls[0]?.[2])), (char) =>
      char.charCodeAt(0),
    ),
  );
  const html = strFromU8(files["OEBPS/chapter-1.xhtml"]);
  expect(links(html)).toEqual(kept("chapter-2.xhtml", "chapter-3.xhtml"));
  expect(html).toMatch(/gone file lost nowhere/);
});

it("follows links in embedded notes from their own folder", async () => {
  await exportAs(
    "v",
    "Site",
    ["In/A.md", "In/C.md", "In/D.md", "Out/C.md", "Beta.md"].map((path) => ({
      path,
      label: path,
    })),
    { format: "site", look: "page" },
  );
  const pages = site.mock.calls.at(-1)?.[1] as { path: string; html: string }[];
  const html = pages.find(({ path }) => path === "In/A.html")?.html ?? "";
  expect(links(html)).toEqual([
    ["beside", "../Out/C.html"],
    ["Beta", "../Beta.html"],
    ["up", "../Out/C.html"],
    ["mine", "../In/C.html"],
  ]);
  expect(html).toContain(" lost ");
});
