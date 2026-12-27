import { katex } from "@mdit/plugin-katex";
import DOMPurify from "dompurify";
import hl from "highlight.js/lib/common";
import MarkdownIt from "markdown-it";
import { full } from "markdown-it-emoji";
import footnote from "markdown-it-footnote";
import {
  type CalcBlock,
  calculateBlocks,
  withAnswers,
} from "../../shared/calculate";
import { calloutHead } from "../../shared/callout";
import { wantsDropCap } from "../../shared/drop-cap";
import { BOARD_COLUMN, parseNote } from "../../shared/heading-blocks";
import { imageAlt } from "../../shared/image-size";
import { noteSyntax } from "../../shared/note-syntax";
import { readsRightToLeft } from "../../shared/text-direction";
import { currentExchange } from "../features/calculations/rates";
import "../features/calculations/calc-block.css";
import {
  headingId,
  renderedLabels,
  visibleLabel,
} from "../features/editor/heading-resolver";
import { displayEquations, numberEquations } from "./equations";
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
  .use(katex, { trust: false, maxSize: 20, throwOnError: false })
  .use(noteSyntax);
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
const plainFence = parser.renderer.rules.fence;
parser.renderer.rules.fence = (tokens, at, options, env, self) => {
  const token = tokens[at];
  const block = (env?.calc as CalcBlock[] | undefined)?.find(
    ({ start }) => start === (token.map?.[0] ?? -2) + 1,
  );
  if (!block) return plainFence?.(tokens, at, options, env, self) ?? "";
  const { escapeHtml } = parser.utils;
  const row = (kind: string, text: string, answer?: string, total = false) =>
    `<div class="calc-line" data-kind="${kind}"${total ? " data-total" : ""}><span>${escapeHtml(text)}</span>${
      answer === undefined
        ? ""
        : `<span class="calc-answer">${escapeHtml(answer)}</span>`
    }</div>`;
  token.attrs = (token.attrs ?? []).filter(([name]) => name !== "class");
  return `<div class="calc-block"${self.renderAttrs(token)} data-copy="${escapeHtml(withAnswers(block))}">${[
    ...block.lines.map((line) =>
      row(line.kind, line.text, line.answer, line.total),
    ),
    ...(block.total ? [row("amount", "Total", block.total, true)] : []),
  ].join("")}</div>\n`;
};

export function renderDocument(
  source: string,
  {
    dropCap = wantsDropCap(source),
    sourceLines = false,
  }: { dropCap?: boolean; sourceLines?: boolean } = {},
) {
  const env = { calc: calculateBlocks(source.split("\n"), currentExchange()) };
  const tokens = parseNote(parser, source, env);
  if (sourceLines) {
    for (const token of tokens) {
      if (
        token.map &&
        !token.hidden &&
        (token.nesting === 1 ||
          token.type === "fence" ||
          token.type === "code_block")
      ) {
        token.attrSet("data-source-start", String(token.map[0] + 1));
        token.attrSet("data-source-end", String(token.map[1]));
      }
    }
  }
  // KaTeX renders the same formula as visual text, MathML and source.
  // Number headings from the same inline Markdown labels as the editor.
  const headingLabels = tokens.flatMap((token, i) => {
    if (token.type !== "heading_open") return [];
    const text = tokens[i + 1].content;
    return [{ text, label: visibleLabel(text, env) }];
  });
  const equations = displayEquations(tokens, sourceLines);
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
    (node, index) => {
      // Board columns are not sections and must not consume section IDs.
      if (node.hasAttribute(BOARD_COLUMN)) return [];
      const { label } = headingLabels[index];
      renderedLabels.set(node, headingLabels[index]);
      const id = headingId(label, ids);
      node.id = id;
      return { label, id, level: Number(node.tagName[1]) };
    },
  );
  for (const node of fragment.querySelectorAll<HTMLElement>(
    "p,li,h1,h2,h3,h4,h5,h6,td,th,blockquote",
  ))
    if (readsRightToLeft(node.textContent ?? "")) node.dir = "rtl";
  addContents(fragment, headings);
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
    if (head.fold) {
      // This works in exported files too, without a script.
      const details = document.createElement("details");
      details.open = head.fold === "+";
      const summary = document.createElement("summary");
      summary.className = "callout-title";
      summary.append(...title.childNodes);
      details.append(summary, ...quote.childNodes);
      quote.append(details);
    } else quote.prepend(title);
  }
  // Heading slugs never contain colons. Move only conflicting generated
  // footnotes, keeping existing heading IDs and ordinary local links intact.
  for (const anchor of fragment.querySelectorAll(
    ".footnote-item, .footnote-ref a",
  )) {
    if (ids.has(anchor.id)) anchor.id = `footnote:${anchor.id}`;
  }
  for (const link of fragment.querySelectorAll(
    ".footnote-ref a, .footnote-backref",
  )) {
    const href = link.getAttribute("href");
    if (href?.startsWith("#") && ids.has(href.slice(1)))
      link.setAttribute("href", `#footnote:${href.slice(1)}`);
  }
  for (const ref of fragment.querySelectorAll("sup a")) {
    const href = ref.getAttribute("href");
    if (href?.startsWith("#"))
      ref.setAttribute(
        "title",
        fragment.getElementById(href.slice(1))?.textContent ?? "",
      );
  }
  numberEquations(fragment, equations, ids);
  return { fragment, headings };
}
/** A line that says only `[toc]` becomes a list of the headings. */
function addContents(
  fragment: DocumentFragment,
  headings: { id: string; level: number }[],
) {
  const lines = [...fragment.querySelectorAll<HTMLElement>("p")].filter(
    (line) =>
      !line.childElementCount &&
      /^\s*\[toc\]\s*$/i.test(line.textContent ?? ""),
  );
  if (!lines.length) return;
  const top = Math.min(...headings.map(({ level }) => level));
  for (const line of lines) {
    const contents = document.createElement("nav");
    contents.className = "contents";
    contents.setAttribute("aria-label", "Contents");
    Object.assign(contents.dataset, line.dataset);
    for (const { id, level } of headings) {
      const link = document.createElement("a");
      link.setAttribute("href", `#${id}`);
      // Rendered names leave out marks and links of the heading.
      link.textContent =
        [...fragment.querySelectorAll("h1,h2,h3,h4,h5,h6")]
          .find((node) => node.id === id)
          ?.textContent?.trim() ?? id;
      link.dataset.level = String(level - top);
      contents.append(link);
    }
    if (!headings.length) contents.textContent = "No headings yet";
    line.replaceWith(contents);
  }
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
  const headings = parseNote(parser, source, {}).filter(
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
