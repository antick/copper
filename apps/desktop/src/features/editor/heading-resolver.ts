import MarkdownIt from "markdown-it";
import { full } from "markdown-it-emoji";
import { headingBlocks } from "../../../shared/heading-blocks";

const markdown = new MarkdownIt().use(full);

/** Scan blocks once so even later link definitions are available to heading labels. */
export function markdownHeadings(source: string) {
  const env = {};
  const ids = new Set<string>();
  return headingBlocks(source, env).map(({ column, ...heading }) => {
    const label = visibleLabel(heading.text, env);
    return { ...heading, label, id: column ? null : headingId(label, ids) };
  });
}

/** Match the text a reader sees, excluding delimiters and link destinations. */
export function visibleLabel(source: string, env: Record<string, unknown>) {
  const tokens = markdown.parseInline(source, env)[0]?.children ?? [];
  return tokens
    .map(({ type, content }) => {
      if (type === "softbreak" || type === "hardbreak") return "\n";
      return type === "text" || type === "code_inline" || type === "emoji"
        ? content
        : "";
    })
    .join("");
}

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[*_`~]/g, "")
    .replace(/[\s-]+/g, " ")
    .trim();

export function headingId(label: string, ids: Set<string>) {
  const base =
    label
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .replace(/\s+/g, "-") || "section";
  let id = base;
  for (let i = 1; ids.has(id); i++) id = `${base}-${i}`;
  ids.add(id);
  return id;
}

export function headingResolver<T extends { text: string; id: string | null }>(
  headings: T[],
) {
  const anchors = new Map<string, T>();
  const exact = new Map<string, T>();
  const normalized = new Map<string, T>();
  for (const heading of headings) {
    if (heading.id === null) continue;
    anchors.set(heading.id, heading);
    const key = plain(heading.text);
    if (!exact.has(heading.text)) exact.set(heading.text, heading);
    if (!normalized.has(key)) normalized.set(key, heading);
  }
  return (name: string) =>
    anchors.get(name) ?? exact.get(name) ?? normalized.get(plain(name));
}

export function renderedHeading(nodes: NodeListOf<HTMLElement>, name: string) {
  const headings = [...nodes]
    .filter((node) => !node.hasAttribute("data-board-column"))
    .map((node) => {
      const text = [...node.childNodes]
        .filter(
          (child) =>
            !(
              child instanceof Element &&
              child.classList.contains("reader-fold")
            ),
        )
        .map((child) => child.textContent)
        .join("");
      return { node, text, id: node.id };
    });
  return headingResolver(headings)(name)?.node;
}
