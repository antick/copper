import { katex } from "@mdit/plugin-katex";
import DOMPurify from "dompurify";
import hl from "highlight.js/lib/common";
import MarkdownIt from "markdown-it";
import { full } from "markdown-it-emoji";
import footnote from "markdown-it-footnote";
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
  return (
    '<img alt="' +
    parser.utils.escapeHtml(token.content) +
    '" data-local="' +
    parser.utils.escapeHtml(String(token.attrGet("src") ?? "")) +
    '">'
  );
};
export function renderDocument(source: string) {
  const fragment = DOMPurify.sanitize(parser.render(source), {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: ["style", "iframe", "object"],
  });
  if (!fragment) throw Error("Cannot render document");
  const ids = new Set<string>();
  const headings = Array.from(
    fragment.querySelectorAll("h1,h2,h3,h4,h5,h6"),
    (node) => {
      const label = node.textContent ?? "";
      const base =
        label
          .toLowerCase()
          .trim()
          .replace(/[^\p{L}\p{N}\s_-]/gu, "")
          .replace(/\s+/g, "-") || "section";
      let id = base;
      for (let i = 1; ids.has(id); i++) id = `${base}-${i}`;
      ids.add(id);
      node.id = id;
      return { label, id, level: Number(node.tagName[1]) };
    },
  );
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
  for (const quote of fragment.querySelectorAll("blockquote")) {
    if (
      /^\[!(NOTE|TIP|WARNING|CAUTION|IMPORTANT)\]/i.test(
        quote.textContent?.trim() ?? "",
      )
    )
      quote.className = "callout";
  }
  for (const ref of fragment.querySelectorAll("sup a")) {
    const href = ref.getAttribute("href");
    if (href?.startsWith("#"))
      ref.setAttribute(
        "title",
        fragment.getElementById(href.slice(1))?.textContent ?? "",
      );
  }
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

// Move complete sibling sections, including any nested headings. The parser
// excludes heading-like lines in fenced code and leaves text before the first heading in place.
export function moveSection(source: string, from: number, to: number) {
  const tokens = parser.parse(source, {});
  const headings = tokens.filter((t) => t.type === "heading_open");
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
  const finish = after(to);
  const chunk = lines.splice(line(from), after(from) - line(from));
  lines.splice(from < to ? finish - chunk.length : line(to), 0, ...chunk);
  if (trailing) lines.push("");
  return lines.join(source.includes("\r\n") ? "\r\n" : "\n");
}
