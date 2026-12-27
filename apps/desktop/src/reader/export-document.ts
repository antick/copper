import { parse as parseYaml } from "yaml";
import { wantsDropCap } from "../../shared/drop-cap";
import { cardFacts, parseFactCard } from "../../shared/fact-card";
import { drawDiagram } from "../features/diagrams/diagram";
import { renderedHeadingResolver } from "../features/editor/heading-resolver";
import { detachContent, embedLinks } from "../features/embeds/embed-content";
import {
  EMBED_DEPTH,
  embedTarget,
  notePart,
} from "../features/embeds/note-part";
import { pictureData } from "../lib/picture-data";
import { renderDocument } from "./render";

export type ExportFormat = "pdf" | "html";

const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const REMOTE_RE = /^https:\/\//i;

/** Remove YAML front matter (note properties) from the start of a note. */
export function stripFrontmatter(source: string) {
  return source.replace(FRONTMATTER_RE, "");
}

export function noteTitle(path: string) {
  return (path.split("/").at(-1) ?? path).replace(/\.(md|markdown)$/i, "");
}

export function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk)
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  return btoa(binary);
}

/** Turn an image URL the reader shows into a data: URL an export can embed. */
async function embeddableImage(url: string | undefined) {
  if (!url) return undefined;
  if (url.startsWith("data:image/")) return url;
  if (!url.startsWith("blob:")) return undefined;
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  return pictureData(picture) ?? undefined;
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** `:body` stands for the page, or for a part of the window in a preview. */
const EXPORT_STYLES = `
:body { max-width: 46rem; margin: 2.5rem auto; padding: 0 1.25rem; color: #1f1d1a; background: #fff;
  font: 16px/1.65 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; }
h1, h2, h3, h4, h5, h6 { line-height: 1.25; margin: 1.6em 0 0.6em; break-after: avoid; }
h1.export-title { margin-top: 0; }
a { color: #773e25; }
img { max-width: 100%; height: auto; }
p.drop-cap { display: flow-root; }
p.drop-cap::first-letter { float: left; padding: 0.07em 0.1em 0 0; font-size: 5.1em; font-weight: 700; line-height: 0.86; }
pre, code { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; }
code { background: #f2efea; border-radius: 4px; padding: 0.1em 0.3em; }
pre { background: #f6f4f0; border: 1px solid #e4dfd6; border-radius: 6px; padding: 0.8em 1em; white-space: pre-wrap; overflow-wrap: anywhere; }
pre code { background: none; padding: 0; }
blockquote { margin: 1em 0; padding: 0.2em 1em; border-left: 3px solid #d8d1c4; color: #4a463f; }
blockquote.embed { color: inherit; }
.note-embed-heading { font-weight: 600; }
blockquote.callout { background: #f6f4f0; border-left-color: #773e25; }
.callout-title { color: #773e25; font-weight: 600; }
table { border-collapse: collapse; margin: 1em 0; }
td, th { border: 1px solid #d8d1c4; padding: 0.35em 0.7em; text-align: left; }
nav.contents a { display: block; }
nav.contents a[data-level="1"] { margin-left: 1.2em; }
nav.contents a[data-level="2"] { margin-left: 2.4em; }
nav.contents a[data-level="3"] { margin-left: 3.6em; }
nav.contents a[data-level="4"] { margin-left: 4.8em; }
nav.contents a[data-level="5"] { margin-left: 6.0em; }
mark { background: #dfefe4; }
kbd { border: 1px solid #d8d1c4; border-radius: 4px; padding: 0 0.35em; font-size: 0.85em; }
.calc-block { margin: 1em 0; padding: 0.6em 0; border: 1px solid #e4dfd6; border-radius: 6px; background: #f6f4f0;
  font: 0.86em/1.6 "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.calc-line { display: flex; justify-content: space-between; gap: 1.5em; min-height: 1.6em; padding: 0 1em; white-space: pre-wrap; }
.calc-line[data-kind="heading"], .calc-line[data-total] .calc-answer { font-weight: 700; }
.calc-line[data-kind="comment"] { color: #6f6a61; }
.calc-answer { color: #773e25; }
hr { border: 0; border-top: 1px solid #e4dfd6; margin: 2em 0; }
li > input[type="checkbox"] { margin-right: 0.4em; }
.hljs-comment, .hljs-quote { color: #6f6a61; font-style: italic; }
.hljs-keyword, .hljs-selector-tag, .hljs-built_in, .hljs-type { color: #8a3b12; }
.hljs-string, .hljs-attr, .hljs-symbol, .hljs-bullet, .hljs-addition { color: #3f6e2a; }
.hljs-number, .hljs-literal, .hljs-variable, .hljs-template-variable { color: #1f5f8b; }
.hljs-title, .hljs-section, .hljs-name { color: #6a3c8c; }
.hljs-deletion { color: #a0302a; }
`;

const LOOKS: Record<ExportLook, string> = {
  page: "",
  manuscript: `
:body { max-width: 40rem; font: 12pt/2 "Courier Prime", "Courier New", Courier, monospace; color: #000; }
article p { margin: 0; text-indent: 3em; }
article :is(li, blockquote, td, th) p, article p:has(> img:only-child) { text-indent: 0; }
h1, h2, h3, h4, h5, h6 { font-size: 12pt; font-weight: 400; text-align: center; margin: 2em 0; }
h1 { text-transform: uppercase; }
hr { border: 0; text-align: center; }
hr::before { content: "#"; }
a { color: inherit; }
`,
  book: `
:body { max-width: 34rem; font: 11.5pt/1.55 "Lora Variable", "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; color: #111; }
article p { margin: 0; text-align: justify; hyphens: auto; }
article p + p { text-indent: 1.5em; }
article :is(li, blockquote, td, th) p { text-align: start; }
h1 { font-weight: 500; font-size: 1.9em; text-align: center; margin: 3em 0 2em; }
h2, h3 { font-weight: 600; font-size: 1.15em; margin: 1.8em 0 0.7em; }
h4, h5, h6 { font-weight: 400; font-style: italic; font-size: 1em; }
hr { border: 0; text-align: center; margin: 1.5em 0; }
hr::before { content: "* * *"; }
a { color: inherit; }
`,
};
const PAGES: Record<ExportLook, string> = {
  page: "@page { margin: 18mm 16mm; }",
  manuscript:
    "@page { margin: 25mm; } @media print { article + article { break-before: page; } }",
  book: "@page { size: 148mm 210mm; margin: 18mm 17mm 20mm; } @media print { article + article { break-before: page; } }",
};

export const EXPORT_LOOKS = ["page", "manuscript", "book"] as const;
export type ExportLook = (typeof EXPORT_LOOKS)[number];
export interface ExportOptions {
  look?: ExportLook;
  /** Starts a single note with a list of its headings. */
  contents?: boolean;
}

/** Nobody can open a closed callout on paper, so all of its text is there. */
const OPEN_ON_PAPER =
  "details::details-content { content-visibility: visible; block-size: auto; }";

/** The styles of an export for a whole page or for a preview in the window. */
export function exportStyles(look: ExportLook = "page", root = "body") {
  const styles = `${EXPORT_STYLES}${LOOKS[look]}`.replaceAll(":body", root);
  return root === "body"
    ? `${PAGES[look]}\n:root { color-scheme: light; }${styles}\n@media print { body { max-width: none; margin: 0; padding: 0; } ${OPEN_ON_PAPER} }\n`
    : styles;
}

interface ExportNote {
  /** Vault path, to notice notes that show each other. */
  path?: string;
  source: string;
  image: (ref: string) => Promise<string | undefined>;
  /** Reads a note that this one shows with `![[Note]]`. */
  note?: (name: string) => Promise<ExportNote | undefined>;
  /** Where a link to a note leads. Without it, such links become text. */
  link?: (name: string) => Promise<string | undefined>;
  /** The same for the address of a file. Without it, such links stay. */
  file?: (address: string) => string | undefined;
  /** Titles that a live list shows now, for a file that can't update. */
  liveList?: (source: string) => Promise<string[]>;
}
export interface ExportSource extends ExportNote {
  title: string;
}

export async function buildExportDocument(
  note: ExportSource,
  options: ExportOptions = {},
) {
  const article = await renderExportArticle(note);
  if (!options.look && !options.contents)
    return wrapDocument(note.title, article.innerHTML);
  const contents = options.contents ? headingList(article) : null;
  if (contents) {
    const title = article.querySelector("h1");
    if (title && title === article.firstElementChild) title.after(contents);
    else article.prepend(contents);
  }
  return wrapDocument(note.title, article.outerHTML, options.look);
}

/** Links to the headings of a note, or null when there are too few. */
function headingList(article: HTMLElement) {
  const [, ...rest] = article.querySelectorAll<HTMLElement>("h1,h2,h3");
  const headings =
    article.firstElementChild?.tagName === "H1"
      ? rest
      : [...article.querySelectorAll<HTMLElement>("h1,h2,h3")];
  if (headings.length < 2) return null;
  const top = Math.min(...headings.map(({ tagName }) => Number(tagName[1])));
  const nav = document.createElement("nav");
  nav.className = "contents";
  for (const [at, heading] of headings.entries()) {
    heading.id ||= `part-${at + 1}`;
    const link = document.createElement("a");
    link.setAttribute("href", `#${heading.id}`);
    link.dataset.level = String(Number(heading.tagName[1]) - top);
    link.textContent = heading.textContent;
    nav.append(link);
  }
  return nav;
}

export async function buildCollectionDocument(
  title: string,
  notes: AsyncIterable<ExportSource & { label: string }>,
  options: ExportOptions = {},
) {
  const list = document.createElement("ol");
  const articles: string[] = [];
  for await (const note of notes) {
    const article = await renderExportArticle(note);
    article.id = `note-${articles.length + 1}`;
    // Keep repeated heading names, footnotes and references local to each note.
    for (const node of article.querySelectorAll("[id]"))
      node.id = `${article.id}-${node.id}`;
    for (const link of article.querySelectorAll('a[href^="#"]')) {
      link.setAttribute(
        "href",
        `#${article.id}-${link.getAttribute("href")?.slice(1)}`,
      );
    }
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.setAttribute("href", `#${article.id}`);
    link.textContent = note.label;
    item.append(link);
    list.append(item);
    articles.push(article.outerHTML);
  }
  if (!articles.length) throw new Error("Select at least one note.");
  return wrapDocument(
    title,
    `<h1 class="export-title">${escapeHtml(title)}</h1><nav><h2>Contents</h2>${list.outerHTML}</nav>${articles.join("\n")}`,
    options.look,
  );
}

/** The properties of a note, or nothing when they can't be read. */
function parseProperties(source: string): Record<string, unknown> {
  const text = /^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)/.exec(source)?.[1];
  try {
    const value: unknown = parseYaml(text ?? "");
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** Links that lead to their place. A note around them must not read them again. */
const placed = new WeakSet<Element>();

/** Puts the text of other notes in the place of `![[Note]]`. */
async function fillEmbeds(
  root: ParentNode,
  from: ExportNote,
  trail: readonly ExportNote[],
) {
  for (const link of embedLinks(root)) {
    const { note: name, part } = embedTarget(link.dataset.wiki ?? "");
    const note = name ? await from.note?.(name) : from;
    if (!note || trail.length > EMBED_DEPTH) continue;
    const again = trail.filter(({ path }) => path === note.path).length;
    if (again > (part && trail.length === 1 ? 1 : 0)) continue;
    const text = notePart(stripFrontmatter(note.source), part);
    if (text === null) continue;
    const { fragment } = renderDocument(text, { dropCap: false });
    detachContent(fragment);
    const quote = document.createElement("blockquote");
    quote.className = "embed";
    quote.append(fragment);
    await fillEmbeds(quote, note, [...trail, note]);
    await finish(quote, note.image);
    const line = link.parentElement;
    if (line?.tagName === "P") line.replaceWith(quote);
    else link.replaceWith(quote);
  }
  for (const code of root.querySelectorAll("pre > code.language-card")) {
    const card = parseFactCard(code.textContent ?? "");
    const about = card.note ? await from.note?.(card.note) : from;
    const { rows, picture } = cardFacts(
      card,
      about ? parseProperties(about.source) : {},
    );
    const box = document.createElement("table");
    box.className = "fact-card";
    for (const { name, value } of rows) {
      const row = box.insertRow();
      const head = document.createElement("th");
      head.textContent = name;
      row.append(head);
      row.insertCell().textContent = value.replace(
        /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
        (_, to, as) => as ?? to,
      );
    }
    const url = picture
      ? await about?.image(picture).then(embeddableImage, () => undefined)
      : undefined;
    const parts: HTMLElement[] = [box];
    if (url) {
      const image = document.createElement("img");
      image.src = url;
      image.alt = card.note;
      parts.unshift(image);
    }
    code.parentElement?.replaceWith(...parts);
  }
  for (const code of root.querySelectorAll("pre > code.language-query")) {
    const names = await from.liveList?.(code.textContent ?? "");
    if (!names) continue;
    const list = document.createElement("ul");
    for (const name of names) {
      const item = document.createElement("li");
      item.textContent = name;
      list.append(item);
    }
    code.parentElement?.replaceWith(list);
  }
  if (from.file)
    for (const link of root.querySelectorAll("a[href]:not([data-wiki])")) {
      const address = link.getAttribute("href") ?? "";
      if (placed.has(link) || /^(?:[a-z][a-z\d+.-]*:|#)/i.test(address))
        continue;
      const href = from.file(address);
      if (href) {
        link.setAttribute("href", href);
        placed.add(link);
      } else link.replaceWith(...link.childNodes);
    }
  // Other notes are not part of the file, so links to them become text.
  for (const link of root.querySelectorAll<HTMLElement>("a[data-wiki]")) {
    const href = await from.link?.(link.dataset.wiki ?? "");
    if (href) {
      link.setAttribute("href", href);
      link.removeAttribute("data-wiki");
      placed.add(link);
    } else link.replaceWith(...link.childNodes);
  }
}

/** A note as HTML with everything in it, before it goes into a document. */
export async function renderExportArticle(note: ExportSource) {
  const { title, source, image } = note;
  const { fragment } = renderDocument(stripFrontmatter(source), {
    dropCap: wantsDropCap(source),
  });
  // Static documents have no reader click handler. Resolve visible names
  // before collection export prefixes each article's IDs and fragments.
  const ids = new Set(
    [...fragment.querySelectorAll("[id]")].map((node) => node.id),
  );
  const resolve = renderedHeadingResolver(
    fragment.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6"),
  );
  for (const link of fragment.querySelectorAll<HTMLAnchorElement>(
    'a[href^="#"]',
  )) {
    let name: string;
    try {
      name = decodeURIComponent(link.hash.slice(1));
    } catch {
      continue; // Keep malformed escapes verbatim.
    }
    if (!name || ids.has(name)) continue;
    const target = resolve(name);
    if (target) link.setAttribute("href", `#${target.id}`);
  }
  const container = document.createElement("article");
  container.append(fragment);

  if (container.firstElementChild?.tagName !== "H1") {
    const heading = document.createElement("h1");
    heading.className = "export-title";
    heading.textContent = title;
    container.prepend(heading);
  }

  await finish(container, image);
  await fillEmbeds(container, note, [note]);
  return container;
}

/** Draws diagrams and puts pictures in, so nothing else has to be loaded. */
async function finish(container: HTMLElement, image: ExportNote["image"]) {
  for (const code of container.querySelectorAll(
    "pre > code.language-mermaid",
  )) {
    try {
      const image = document.createElement("img");
      image.alt = code.textContent ?? "Diagram";
      image.src = await drawDiagram(code.textContent ?? "");
      code.parentElement?.replaceWith(image);
    } catch {
      // Keep the diagram source when Mermaid cannot render it.
    }
  }
  // Task boxes are set as DOM properties; keep their state in the markup.
  for (const box of container.querySelectorAll<HTMLInputElement>(
    'input[type="checkbox"]',
  )) {
    box.toggleAttribute("checked", box.checked);
    box.setAttribute("disabled", "");
  }
  for (const block of container.querySelectorAll("[data-copy]"))
    block.removeAttribute("data-copy");
  // Browsers render MathML natively, so the exported file needs no KaTeX fonts.
  for (const visual of container.querySelectorAll(".katex-html"))
    visual.remove();
  // The source of a formula is left as loose text in it. Some programs would
  // show it beside the formula, so it becomes its description.
  for (const math of container.querySelectorAll("math")) {
    const loose = [...math.childNodes].filter(
      ({ nodeType }) => nodeType === Node.TEXT_NODE,
    );
    const source =
      math.querySelector("annotation")?.textContent ??
      loose.map(({ textContent }) => textContent).join("");
    if (source.trim()) math.setAttribute("alttext", source.trim());
    for (const text of loose) text.remove();
  }

  for (const element of container.querySelectorAll("img")) {
    const ref = element.getAttribute("data-local");
    element.removeAttribute("data-local");
    if (!ref) continue;
    if (REMOTE_RE.test(ref)) {
      element.setAttribute("src", ref);
      continue;
    }
    const url = await image(ref)
      .then(embeddableImage)
      .catch(() => undefined);
    if (url) element.setAttribute("src", url);
    else element.replaceWith(document.createTextNode(element.alt || ref));
  }
}

export function wrapDocument(title: string, html: string, look?: ExportLook) {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; style-src 'unsafe-inline'">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>${exportStyles(look)}</style>`,
    "</head>",
    "<body>",
    html,
    "</body>",
    "</html>",
  ].join("\n");
}
