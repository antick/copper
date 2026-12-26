import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildDocx } from "@/features/export/docx-export";
import { buildEpub } from "@/features/export/epub-export";
import { buildSite, pageLink, sitePaths } from "@/features/export/site-export";
import {
  buildExportDocument,
  exportStyles,
  renderExportArticle,
} from "@/reader/export-document";

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const SOURCE = `# Trip & more

Some **bold**, *soft* and \`code\` with [a site](https://example.com).

- [x] Tickets
- [ ] Hotel
  1. Call

| Day | Plan |
| --- | ---- |
| Mon | Walk |

> A quote

\`\`\`js
one < two
three
\`\`\`

![Map](map.png)

$x^2$
`;
const render = (source = SOURCE, title = "Trip") =>
  renderExportArticle({
    title,
    source,
    path: `${title}.md`,
    image: async () => PNG,
  });
const text = (files: Record<string, Uint8Array>, name: string) => {
  const file = files[name];
  if (!file) throw new Error(`${name} is missing`);
  return strFromU8(file);
};

describe("Word", () => {
  it("writes headings, lists, tables and links as Word knows them", async () => {
    const files = unzipSync(await buildDocx("Trip", [await render()]));
    const xml = text(files, "word/document.xml");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    expect(xml).toContain('w:val="Heading1"');
    expect(xml).toContain("Trip &amp; more");
    expect(xml).toMatch(/<w:b\/>.*bold/s);
    expect(xml).toContain("☑ ");
    expect(xml).toContain("<w:numPr>");
    expect(xml).toContain("<w:tbl>");
    expect(xml).toContain("one &lt; two");
    expect(doc.documentElement.textContent?.match(/x\^2|x2/g)).toEqual(["x^2"]);
    expect(text(files, "word/_rels/document.xml.rels")).toContain(
      "https://example.com",
    );
  });
});

describe("ePub", () => {
  it("makes valid chapters with their pictures inside the book", async () => {
    const book = buildEpub("My book", [
      { label: "Trip & more", article: await render() },
      { label: "Two", article: await render("Hello<br>you", "Two") },
    ]);
    // The first file must be the type, as plain bytes.
    expect(strFromU8(book.slice(30, 58))).toBe("mimetypeapplication/epub+zip");
    const files = unzipSync(book);
    for (const name of [
      "OEBPS/chapter-1.xhtml",
      "OEBPS/chapter-2.xhtml",
      "OEBPS/nav.xhtml",
      "OEBPS/content.opf",
    ]) {
      const parsed = new DOMParser().parseFromString(
        text(files, name),
        "application/xml",
      );
      expect(parsed.querySelector("parsererror"), name).toBeNull();
    }
    const chapter = text(files, "OEBPS/chapter-1.xhtml");
    expect(chapter).not.toContain("<input");
    expect(chapter).not.toContain("data:");
    expect(text(files, "OEBPS/nav.xhtml")).toContain("Trip &amp; more");
    expect(text(files, "OEBPS/content.opf")).toContain(
      'href="chapter-2.xhtml"',
    );
  });
});

describe("website", () => {
  it("gives each note its own page with working links", async () => {
    expect([
      ...sitePaths(["A/Plan?.md", "A/Plan.md", "Index.md"]).values(),
    ]).toEqual(["A/Plan.html", "A/Plan-2.html", "Index-2.html"]);
    expect(pageLink("A/B/x.html", "C/Ö y.html")).toBe(
      "../../C/%C3%96%20y.html",
    );
    const pages = buildSite("Garden", [
      { path: "A/One.md", label: "One", article: await render("One", "One") },
      { path: "Two.md", label: "Two", article: await render("Two", "Two") },
    ]);
    expect(pages.map(({ path }) => path)).toEqual([
      "index.html",
      "A/One.html",
      "Two.html",
    ]);
    const one = new DOMParser().parseFromString(
      pages[1]?.html ?? "",
      "text/html",
    );
    expect(
      [...one.querySelectorAll("nav a")].map((link) =>
        link.getAttribute("href"),
      ),
    ).toEqual(["../index.html", "../A/One.html", "../Two.html"]);
    expect(one.querySelector("a[aria-current]")?.textContent).toBe("One");
    expect(one.querySelector("script")).toBeNull();
  });
});

describe("styles", () => {
  it("starts a note with its headings when that is wanted", async () => {
    const source = "# Trip\n\n## Day 1\n\n### Food\n\n## Day 2\n";
    const html = await buildExportDocument(
      { title: "Trip", source, image: async () => undefined },
      { contents: true, look: "book" },
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const links = [...doc.querySelectorAll("nav.contents a")];
    expect(links.map(({ textContent }) => textContent)).toEqual([
      "Day 1",
      "Food",
      "Day 2",
    ]);
    for (const link of links)
      expect(doc.querySelector(link.getAttribute("href") ?? "")).not.toBeNull();
    expect(html).toContain("148mm 210mm");
  });

  it("keeps the styles of a preview in its own place", () => {
    const styles = exportStyles("manuscript", ".sheet");
    expect(styles).toContain(".sheet {");
    expect(styles).not.toMatch(/@page|:body|\bbody\b/);
  });
});
