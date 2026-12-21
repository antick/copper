import {
  documentDraftKey,
  readDocumentDraft,
} from "@/features/editor/document-drafts";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { diagram, renderDocument } from "@/reader/render";

export type NoteExportFormat = "pdf" | "html";

const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const WIKI_RE = /(!?)\[\[([^\]\n]+)\]\]/g;
const REMOTE_RE = /^https:\/\//i;

/** Remove YAML front matter (note properties) from the start of a note. */
export function stripFrontmatter(source: string) {
  return source.replace(FRONTMATTER_RE, "");
}

/** Replace wiki links with the text the editor shows for them. */
export function wikiLinksToText(source: string) {
  return source.replace(WIKI_RE, (_match, _embed: string, inner: string) => {
    const [target, alias] = inner.split("|");
    if (alias?.trim()) return alias.trim();
    const name = (target.split("#")[0] || target).split("/").at(-1) ?? target;
    return name.replace(/\.(md|markdown)$/i, "").trim();
  });
}

export function noteTitle(path: string) {
  return (path.split("/").at(-1) ?? path).replace(/\.(md|markdown)$/i, "");
}

/** Resolve a Markdown link reference relative to the note that contains it. */
export function resolveVaultPath(notePath: string, ref: string) {
  const parts = notePath.split("/").slice(0, -1);
  for (const piece of decodeURIComponent(ref.split(/[?#]/)[0]).split("/")) {
    if (piece === "..") {
      if (!parts.pop()) return undefined;
    } else if (piece && piece !== ".") parts.push(piece);
  }
  return parts.length ? parts.join("/") : undefined;
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk)
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  return btoa(binary);
}

async function vaultImageDataUrl(vaultId: string, path: string) {
  const [metadata, bytes] = await Promise.all([
    copper.files.binaryMetadata(vaultId, path),
    copper.files.readBinary(vaultId, path),
  ]);
  if (!metadata.mimeType.startsWith("image/")) return undefined;
  return `data:${metadata.mimeType};base64,${bytesToBase64(bytes)}`;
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
pre, code { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; }
code { background: #f2efea; border-radius: 4px; padding: 0.1em 0.3em; }
pre { background: #f6f4f0; border: 1px solid #e4dfd6; border-radius: 6px; padding: 0.8em 1em; white-space: pre-wrap; overflow-wrap: anywhere; }
pre code { background: none; padding: 0; }
blockquote { margin: 1em 0; padding: 0.2em 1em; border-left: 3px solid #d8d1c4; color: #4a463f; }
blockquote.callout { background: #f6f4f0; border-left-color: #773e25; }
table { border-collapse: collapse; margin: 1em 0; }
td, th { border: 1px solid #d8d1c4; padding: 0.35em 0.7em; text-align: left; }
hr { border: 0; border-top: 1px solid #e4dfd6; margin: 2em 0; }
li > input[type="checkbox"] { margin-right: 0.4em; }
.hljs-comment, .hljs-quote { color: #6f6a61; font-style: italic; }
.hljs-keyword, .hljs-selector-tag, .hljs-built_in, .hljs-type { color: #8a3b12; }
.hljs-string, .hljs-attr, .hljs-symbol, .hljs-bullet, .hljs-addition { color: #3f6e2a; }
.hljs-number, .hljs-literal, .hljs-variable, .hljs-template-variable { color: #1f5f8b; }
.hljs-title, .hljs-section, .hljs-name { color: #6a3c8c; }
.hljs-deletion { color: #a0302a; }
`;

/**
 * Build a standalone HTML document for a note. It contains no scripts, embeds
 * Vault images, and keeps only remote `https:` images as links.
 */
export async function buildNoteExport(
  vaultId: string,
  path: string,
  source: string,
) {
  const title = noteTitle(path);
  const body = wikiLinksToText(stripFrontmatter(source));
  const { fragment } = renderDocument(body);
  const container = document.createElement("article");
  container.append(fragment);

  if (container.firstElementChild?.tagName !== "H1") {
    const heading = document.createElement("h1");
    heading.className = "export-title";
    heading.textContent = title;
    container.prepend(heading);
  }

  for (const code of container.querySelectorAll(
    "pre > code.language-mermaid",
  )) {
    try {
      await diagram(code);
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
  // Browsers render MathML natively, so the exported file needs no KaTeX fonts.
  for (const visual of container.querySelectorAll(".katex-html"))
    visual.remove();

  for (const image of container.querySelectorAll("img")) {
    const ref = image.getAttribute("data-local");
    image.removeAttribute("data-local");
    if (!ref) continue;
    if (REMOTE_RE.test(ref)) {
      image.setAttribute("src", ref);
      continue;
    }
    const target = resolveVaultPath(path, ref);
    const url = target
      ? await vaultImageDataUrl(vaultId, target).catch(() => undefined)
      : undefined;
    if (url) image.setAttribute("src", url);
    else image.replaceWith(document.createTextNode(image.alt || ref));
  }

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
    container.innerHTML,
    "</body>",
    "</html>",
  ].join("\n");
}

/**
 * Read what the editor shows: save pending edits first, and fall back to the
 * recovery draft when the save cannot complete.
 */
export async function readNoteForExport(vaultId: string, path: string) {
  try {
    await flushOpenDocuments(vaultId);
  } catch {
    // A remaining draft is exported below; other notes' drafts do not matter.
  }
  const draft = readDocumentDraft(documentDraftKey(vaultId, path));
  if (draft) return draft.contents;
  const [contents] = await copper.files.read(vaultId, path);
  return contents;
}

export type NoteExportResult = "saved" | "canceled";

export async function exportNote(
  vaultId: string,
  path: string,
  format: NoteExportFormat,
): Promise<NoteExportResult> {
  const source = await readNoteForExport(vaultId, path);
  const html = await buildNoteExport(vaultId, path, source);
  return copper.files.exportNote(format, noteTitle(path), html);
}
