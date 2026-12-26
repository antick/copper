import { katex } from "@mdit/plugin-katex";
import DOMPurify from "dompurify";
import hl from "highlight.js/lib/common";
import MarkdownIt from "markdown-it";
import { full } from "markdown-it-emoji";
import footnote from "markdown-it-footnote";
import { calloutHead } from "../../shared/callout";
import { wantsDropCap } from "../../shared/drop-cap";
import { imageAlt } from "../../shared/image-size";
import { findBoards, withoutBoardMarks } from "../../shared/task-board";
import { headingId } from "../features/editor/heading-resolver";
import { equationLabels, numberEquations } from "./equations";
import "katex/dist/katex.min.css";

const parser = new MarkdownIt({
  html: false,
  linkify: true,
  highlight: (code, lang) =>
    hl.getLanguage(lang)
      ? hl.highlight(code, { language: lang, ignoreIllegals: true }).value
      : "",
})
  .use(footnote)
  .use(full)
  .use(katex, { trust: false, maxSize: 20, throwOnError: false });
parser.renderer.rules.image = (tokens, i) => {
  const token = tokens[i];
  const { alt, width } = imageAlt(token.content);
  return (
    "<img" +
    (width ? ` width="${width}"` : "") +
    ' alt="' +
    parser.utils.escapeHtml(alt) +
    '" data-local="' +
    parser.utils.escapeHtml(String(token.attrGet("src") ?? "")) +
    '">'
  );
};
const BOARD_COLUMN = "data-board-column";

/**
 * Empties the lines of a note's properties, which would read as a heading.
 * The lines stay, so the ones below keep their numbers.
 */
function withoutProperties(source: string): string {
  const block = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?=\r?\n|$)/.exec(source)?.[0];
  // Without a property inside, the lines are dividers around text.
  if (!block || !/\n[\w"'-][^\n:]*:(?:\s|$)/.test(block)) return source;
  return "\n".repeat(block.split("\n").length - 1) + source.slice(block.length);
}

/** Reads a note. Headings that are columns of a task board are marked. */
function parseNote(source: string, env: Record<string, unknown>) {
  const text = withoutProperties(source);
  const boards = findBoards(text.split("\n"));
  const tokens = parser.parse(withoutBoardMarks(text), env);
  for (const token of tokens) {
    const line = token.map?.[0] ?? -1;
    if (
      token.type === "heading_open" &&
      boards.some(({ start, end }) => start < line && line < end)
    )
      token.attrSet(BOARD_COLUMN, "");
  }
  return tokens;
}

export function renderDocument(
  source: string,
  {
    dropCap = wantsDropCap(source),
    sourceLines = false,
  }: { dropCap?: boolean; sourceLines?: boolean } = {},
) {
  const env = {};
  const tokens = parseNote(source, env);
  if (sourceLines) {
    for (const token of tokens) {
      if (token.map && token.nesting === 1 && !token.hidden) {
        token.attrSet("data-source-start", String(token.map[0] + 1));
        token.attrSet("data-source-end", String(token.map[1]));
      }
    }
  }
  const labels = equationLabels(tokens);
  const fragment = DOMPurify.sanitize(
    parser.renderer.render(tokens, parser.options, env),
    {
      RETURN_DOM_FRAGMENT: true,
      FORBID_TAGS: ["style", "iframe", "object"],
    },
  );
  if (!fragment) throw Error("Cannot render document");
  const ids = new Set<string>();
  const headings = [...fragment.querySelectorAll("h1,h2,h3,h4,h5,h6")].flatMap(
    (node) => {
      // Board columns are not sections and must not consume section IDs.
      if (node.hasAttribute(BOARD_COLUMN)) return [];
      const label = node.textContent ?? "";
      const id = headingId(label, ids);
      node.id = id;
      return { label, id, level: Number(node.tagName[1]) };
    },
  );
  // Keep board anchors available without shifting any real section's ID.
  for (const column of fragment.querySelectorAll(`[${BOARD_COLUMN}]`))
    column.id = headingId(column.textContent ?? "", ids);
  for (const paragraph of fragment.querySelectorAll("li > p:first-child,li")) {
    const first = paragraph.firstChild;
    if (
      first?.nodeType === Node.TEXT_NODE &&
      /^\[[ xX]\] /.test(first.textContent ?? "")
    ) {
      const box = document.createElement("input");
      box.type = "checkbox";
      box.disabled = true;
      box.checked = first.textContent?.[1] !== " ";
      first.textContent = first.textContent?.slice(3) ?? "";
      paragraph.prepend(box);
    }
  }
  if (dropCap) {
    const first = [...fragment.children].find(
      (node) => !/^H[R1-6]$/.test(node.tagName),
    );
    if (
      first?.tagName === "P" &&
      /^["'“‘«(¿¡]?[\p{L}\p{N}]/u.test(first.textContent ?? "")
    )
      first.classList.add("drop-cap");
  }
  for (const quote of fragment.querySelectorAll("blockquote")) {
    const paragraph = quote.querySelector(":scope > p:first-child");
    const text = paragraph?.firstChild;
    if (!paragraph || text?.nodeType !== Node.TEXT_NODE) continue;
    const source = (text.textContent ?? "").trimStart();
    const head = calloutHead(source.split("\n")[0]?.trimEnd() ?? "");
    if (!head) continue;
    text.textContent = source.slice(head.markLength);
    // The rest of the first line is the title, bold words and links included.
    const title = document.createElement("p");
    title.className = "callout-title";
    while (paragraph.firstChild) {
      const node = paragraph.firstChild;
      const written = node.textContent ?? "";
      const end = node.nodeType === Node.TEXT_NODE ? written.indexOf("\n") : -1;
      if (end >= 0) {
        title.append(written.slice(0, end));
        node.textContent = written.slice(end + 1);
        break;
      }
      title.append(node);
    }
    if (!title.textContent?.trim()) title.textContent = head.title;
    if (!paragraph.hasChildNodes()) paragraph.remove();
    quote.className = "callout";
    quote.dataset.tone = head.tone;
    quote.prepend(title);
  }
  for (const ref of fragment.querySelectorAll("sup a")) {
    const href = ref.getAttribute("href");
    if (href?.startsWith("#"))
      ref.setAttribute(
        "title",
        fragment.getElementById(href.slice(1))?.textContent ?? "",
      );
  }
  numberEquations(fragment, labels, ids);
  return { fragment, headings };
}
export async function diagram(code: Element) {
  const { render } = await import("mermaid");
  const { svg } = await render(
    `m${crypto.randomUUID().replaceAll("-", "")}`,
    code.textContent ?? "",
  );
  const image = document.createElement("img");
  image.alt = code.textContent ?? "Diagram";
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  code.parentElement?.replaceWith(image);
}

/** Two adjoining ranges of one-based lines, with an exclusive end. */
export interface SectionSwap {
  first: number;
  middle: number;
  end: number;
}

// Move complete sibling sections, including any nested headings. The parser
// excludes heading-like lines in fenced code, task boards stay whole, and leaves text before the first heading in place.
export function moveSection(
  source: string,
  from: number,
  to: number,
  apply?: (text: string, swap: SectionSwap) => void,
) {
  const headings = parseNote(source, {}).filter(
    (t) => t.type === "heading_open" && t.attrGet(BOARD_COLUMN) === null,
  );
  const start = headings[from],
    end = headings[to];
  if (!start || !end || from === to || start.tag !== end.tag) return source;
  const a = Math.min(from, to),
    b = Math.max(from, to);
  if (headings.slice(a, b + 1).some((t) => t.level !== 0 || t.tag < start.tag))
    return source;
  const lines = source.split(/\r?\n/);
  const line = (i: number) => headings[i]?.map?.[0] ?? lines.length;
  const after = (i: number) => {
    let next = i + 1;
    while (next < headings.length && headings[next].tag > start.tag) next++;
    return line(next);
  };
  const trailing = lines.at(-1) === "";
  if (trailing) lines.pop();
  const swap = {
    first: line(a) + 1,
    middle: (from < to ? after(from) : line(from)) + 1,
    end: after(b) + 1,
  };
  const finish = after(to);
  const chunk = lines.splice(line(from), after(from) - line(from));
  lines.splice(from < to ? finish - chunk.length : line(to), 0, ...chunk);
  if (trailing) lines.push("");
  const text = lines.join(source.includes("\r\n") ? "\r\n" : "\n");
  if (text !== source) apply?.(text, swap);
  return text;
}
