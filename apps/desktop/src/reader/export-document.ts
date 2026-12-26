import { wantsDropCap } from "../../shared/drop-cap";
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

const EXPORT_STYLES = `
@page { margin: 18mm 16mm; }
:root { color-scheme: light; }
body { max-width: 46rem; margin: 2.5rem auto; padding: 0 1.25rem; color: #1f1d1a; background: #fff;
  font: 16px/1.65 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; }
@media print { body { max-width: none; margin: 0; padding: 0; } }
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

interface ExportNote {
  /** Vault path, to notice notes that show each other. */
  path?: string;
  source: string;
  image: (ref: string) => Promise<string | undefined>;
  /** Reads a note that this one shows with `![[Note]]`. */
  note?: (name: string) => Promise<ExportNote | undefined>;
  /** Titles that a live list shows now, for a file that can't update. */
  liveList?: (source: string) => Promise<string[]>;
}
interface ExportSource extends ExportNote {
  title: string;
}

export async function buildExportDocument(note: ExportSource) {
  return wrapDocument(note.title, (await renderArticle(note)).innerHTML);
}

export async function buildCollectionDocument(
  title: string,
  notes: AsyncIterable<ExportSource & { label: string }>,
) {
  const list = document.createElement("ol");
  const articles: string[] = [];
  for await (const note of notes) {
    const article = await renderArticle(note);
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
  );
}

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
  // Other notes are not part of the file, so links to them become text.
  for (const link of root.querySelectorAll("a[data-wiki]"))
    link.replaceWith(...link.childNodes);
}

async function renderArticle(note: ExportSource) {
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

function wrapDocument(title: string, html: string) {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; style-src 'unsafe-inline'">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>${EXPORT_STYLES}</style>`,
    "</head>",
    "<body>",
    html,
    "</body>",
    "</html>",
  ].join("\n");
}
