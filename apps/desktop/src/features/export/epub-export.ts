import { strToU8, type Zippable, zipSync } from "fflate";
import { type ExportLook, exportStyles } from "@/reader/export-document";

const escapeXml = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] ?? char,
  );
/** XML can't hold most control characters, which text from a PDF can have. */
const xmlFile = (text: string) =>
  strToU8(
    text
      .replace(/[\v\f]/g, " ")
      // biome-ignore lint/suspicious/noControlCharactersInRegex: these make a chapter unreadable
      .replace(/[\u0000-\u0008\u000e-\u001f\ufffe\uffff]/g, ""),
  );
const page = (title: string, body: string, nav = "") =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${escapeXml(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body${nav}>${body}</body></html>`;

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/webp": "webp",
};

/** The file of a chapter in the book, counted from 0. */
export const chapterFile = (at: number) => `chapter-${at + 1}.xhtml`;

/** An ePub 3 book with one chapter for each note. */
export function buildEpub(
  title: string,
  chapters: readonly { label: string; article: HTMLElement }[],
  look: ExportLook = "book",
  now = new Date(),
): Uint8Array {
  const files: Zippable = {
    // Readers look for this file first, without compression.
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(
      '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    ),
    "OEBPS/style.css": strToU8(
      exportStyles(look)
        .replace(/@page[^{]*\{[^}]*\}/g, "")
        // The reader chooses the size of the page and its margins.
        .replace(/max-width:[^;]+;/g, ""),
    ),
  };
  const manifest: string[] = [];
  const pictures = new Map<string, string>();
  const names = chapters.map((_, at) => chapterFile(at));
  for (const [at, { label, article }] of chapters.entries()) {
    const copy = article.cloneNode(true) as HTMLElement;
    for (const image of copy.querySelectorAll("img")) {
      const source = image.getAttribute("src") ?? "";
      const match = /^data:([\w/+.-]+)(;base64)?,(.*)$/s.exec(source);
      const extension = EXTENSIONS[match?.[1] ?? ""];
      if (!match || !extension) {
        // A book must hold all of its pictures.
        image.replaceWith(document.createTextNode(image.alt || source));
        continue;
      }
      let name = pictures.get(source);
      if (!name) {
        name = `picture-${pictures.size + 1}.${extension}`;
        pictures.set(source, name);
        const raw = match[3] ?? "";
        files[`OEBPS/${name}`] = match[2]
          ? Uint8Array.from(atob(raw), (char) => char.charCodeAt(0))
          : strToU8(decodeURIComponent(raw));
        manifest.push(
          `<item id="p${pictures.size}" href="${name}" media-type="${match[1]}"/>`,
        );
      }
      image.setAttribute("src", name);
      image.setAttribute("alt", image.alt);
    }
    for (const box of copy.querySelectorAll('input[type="checkbox"]'))
      box.replaceWith(
        document.createTextNode(box.hasAttribute("checked") ? "☑ " : "☐ "),
      );
    for (const node of copy.querySelectorAll("*"))
      for (const { name } of [...node.attributes])
        if (/^(data-|on)|^(contenteditable|draggable|tabindex)$/.test(name))
          node.removeAttribute(name);
    const body = new XMLSerializer().serializeToString(copy);
    const math = copy.querySelector("math") ? ' properties="mathml"' : "";
    files[`OEBPS/${names[at]}`] = xmlFile(page(label, body));
    manifest.push(
      `<item id="c${at + 1}" href="${names[at]}" media-type="application/xhtml+xml"${math}/>`,
    );
  }
  const list = chapters
    .map(
      ({ label }, at) =>
        `<li><a href="${names[at]}">${escapeXml(label)}</a></li>`,
    )
    .join("");
  files["OEBPS/nav.xhtml"] = xmlFile(
    page(
      title,
      `<nav epub:type="toc"><h1>${escapeXml(title)}</h1><ol>${list}</ol></nav>`,
    ),
  );
  files["OEBPS/content.opf"] = xmlFile(
    `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:${crypto.randomUUID()}</dc:identifier><dc:title>${escapeXml(title)}</dc:title><dc:language>${escapeXml(navigator.language || "en")}</dc:language><meta property="dcterms:modified">${now.toISOString().replace(/\.\d{3}/, "")}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>${manifest.join("")}</manifest><spine>${chapters.map((_, at) => `<itemref idref="c${at + 1}"/>`).join("")}</spine></package>`,
  );
  return zipSync(files, { level: 6 });
}
