import TurndownService from "turndown";
import { safeExternalUrl } from "@/lib/safe-url";

/** Longer pages would freeze the editor, so they are pasted as text. */
const MAX_HTML = 2_000_000;
const FORMATTED =
  "a[href],strong,b,em,i,del,s,strike,h1,h2,h3,h4,h5,h6,ul,ol,table,pre,code,blockquote,img,hr,input[type=checkbox]";

/** Names the styles that word processors use in place of tags. */
function tagStyles(body: HTMLElement) {
  // Google Docs wraps everything in a bold tag that is not bold.
  for (const node of body.querySelectorAll<HTMLElement>("b,strong,i,em")) {
    const { fontWeight, fontStyle } = node.style;
    const bold = /^(B|STRONG)$/.test(node.tagName);
    if (bold ? /^(normal|400)$/.test(fontWeight) : fontStyle === "normal")
      node.replaceWith(...node.childNodes);
  }
  for (const node of body.querySelectorAll<HTMLElement>("span[style]")) {
    if (!node.textContent?.trim()) continue;
    const { fontWeight, fontStyle, textDecoration } = node.style;
    const names = [
      // Headings are bold already.
      ...((fontWeight === "bold" || Number(fontWeight) >= 600) &&
      !node.closest("h1,h2,h3,h4,h5,h6,th,strong,b")
        ? ["strong"]
        : []),
      ...(fontStyle === "italic" && !node.closest("em,i") ? ["em"] : []),
      ...(textDecoration.includes("line-through") && !node.closest("del,s")
        ? ["del"]
        : []),
    ];
    for (const name of names) {
      const tag = node.ownerDocument.createElement(name);
      tag.append(...node.childNodes);
      node.append(tag);
    }
  }
}

/** Brackets and spaces would end a Markdown link early. */
const inLink = (url: string) =>
  url.replace(/[()\s]/g, (character) =>
    character === "(" ? "%28" : character === ")" ? "%29" : "%20",
  );

/** How a picture's address is written in the Markdown made here. */
export const imageTarget = inLink;

const cellText = (content: string) =>
  content
    .trim()
    .replace(/\s*\n\s*/g, " ")
    .replace(/(?<!\\)\|/g, "\\|");

function tableRows(table: HTMLTableElement, service: TurndownService) {
  return [...table.rows].map((row) =>
    [...row.cells].flatMap((cell) => [
      cellText(service.turndown(cell.innerHTML)),
      // Markdown has no merged cells, so the rest stay empty.
      ...Array.from({ length: Math.min(cell.colSpan, 50) - 1 }, () => ""),
    ]),
  );
}

function converter() {
  const service = new TurndownService({
    headingStyle: "atx",
    hr: "---",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    emDelimiter: "*",
  });
  service.remove([
    "script",
    "style",
    "noscript",
    "iframe",
    "object",
    "title",
    "meta",
    "button",
    "template",
  ] as (keyof HTMLElementTagNameMap)[]);
  service.addRule("strike", {
    filter: (node) => ["DEL", "S", "STRIKE"].includes(node.nodeName),
    replacement: (content) => (content.trim() ? `~~${content.trim()}~~` : ""),
  });
  service.addRule("checkbox", {
    filter: (node) =>
      node.nodeName === "INPUT" && node.getAttribute("type") === "checkbox",
    replacement: (_content, node) =>
      (node as HTMLElement).hasAttribute("checked") ? "[x] " : "[ ] ",
  });
  // The default uses three spaces after the mark, which Copper never writes.
  service.addRule("item", {
    filter: "li",
    replacement: (content, node, options) => {
      const parent = node.parentNode as HTMLElement | null;
      const index = parent
        ? [...parent.children].indexOf(node as HTMLElement)
        : 0;
      const start = Number(parent?.getAttribute("start") ?? 1) || 1;
      const mark =
        parent?.nodeName === "OL"
          ? `${start + index}. `
          : `${options.bulletListMarker} `;
      const text = content
        .replace(/^\n+|\n+$/g, "")
        .replace(/^(\[[ x]\])\s+/, "$1 ")
        .replace(/\n/g, `\n${" ".repeat(mark.length)}`)
        .replace(/^ +$/gm, "");
      return `${mark}${text}${node.nextSibling ? "\n" : ""}`;
    },
  });
  service.addRule("link", {
    filter: (node) => node.nodeName === "A" && node.hasAttribute("href"),
    replacement: (content, node) => {
      const text = content.trim().replace(/\s*\n\s*/g, " ");
      if (!text) return "";
      const href = (node as HTMLElement).getAttribute("href") ?? "";
      const url =
        safeExternalUrl(href) ?? (/^mailto:/i.test(href) ? href : undefined);
      // A script or a page's own path leads nowhere from a note.
      if (!url) return content;
      const written = (node as HTMLElement).textContent?.trim();
      if (written === href || written === url) return written;
      return `[${text}](${inLink(url)})`;
    },
  });
  service.addRule("image", {
    filter: "img",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const url = safeExternalUrl(element.getAttribute("src") ?? "");
      const alt = (element.getAttribute("alt") ?? "")
        .replace(/[[\]\n]/g, " ")
        .trim();
      return url ? `![${alt}](${inLink(url)})` : alt;
    },
  });
  service.addRule("code", {
    filter: "pre",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const text = (element.textContent ?? "").replace(/\n$/, "");
      const language =
        /\b(?:language|lang|highlight-source)-([\w+#-]+)/.exec(
          `${element.className} ${element.querySelector("code")?.className ?? ""} ${element.parentElement?.className ?? ""}`,
        )?.[1] ?? "";
      const longest = Math.max(
        2,
        ...(text.match(/`{3,}/g) ?? []).map((run) => run.length),
      );
      const fence = "`".repeat(longest + 1);
      return `\n\n${fence}${language}\n${text}\n${fence}\n\n`;
    },
  });
  service.addRule("table", {
    filter: "table",
    replacement: (content, node) => {
      const table = node as HTMLTableElement;
      const rows = tableRows(table, service).filter((row) => row.length);
      const width = Math.max(0, ...rows.map((row) => row.length));
      // One cell or column is a page's layout rather than a table.
      if (width < 2) return `\n\n${content.trim()}\n\n`;
      const header = table.querySelector("th") ? rows.shift() : undefined;
      const line = (row: readonly string[]) =>
        `| ${Array.from({ length: width }, (_, at) => row[at] ?? "").join(" | ")} |`;
      return `\n\n${[
        line(header ?? []),
        line(Array.from({ length: width }, () => "---")),
        ...rows.map(line),
      ].join("\n")}\n\n`;
    },
  });
  return service;
}

let service: TurndownService | undefined;

/**
 * Markdown for copied HTML, or null when it has no formatting to keep. The
 * HTML is parsed in a document that runs no scripts and loads nothing.
 */
export function htmlToMarkdown(html: string): string | null {
  if (html.length > MAX_HTML) return null;
  const { body } = new DOMParser().parseFromString(html, "text/html");
  tagStyles(body);
  if (!body.querySelector(FORMATTED)) return null;
  // Code editors copy a single line as a block of its own.
  const [only] = body.children;
  if (
    body.children.length === 1 &&
    only?.nodeName === "PRE" &&
    !only.textContent?.trim().includes("\n")
  )
    return null;
  service ??= converter();
  const markdown = service
    .turndown(body)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+$/gm, (spaces, at: number, all: string) =>
      // Two spaces before more text are a line break.
      spaces === "  " && all[at + 2] === "\n" && all[at + 3] !== "\n"
        ? spaces
        : "",
    )
    .trim();
  return markdown || null;
}
