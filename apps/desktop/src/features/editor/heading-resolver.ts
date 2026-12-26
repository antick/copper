import MarkdownIt from "markdown-it";
import { full } from "markdown-it-emoji";
import { headingBlocks } from "../../../shared/heading-blocks";

const markdown = new MarkdownIt().use(full);

/** Scan blocks once so even later link definitions are available to heading labels. */
export function markdownHeadings(source: string) {
  const env = {};
  const ids = new Set<string>();
  return headingBlocks(source, env).map((heading) => {
    const label = visibleLabel(heading.text, env);
    return {
      ...heading,
      label,
      id: heading.column ? null : headingId(label, ids),
    };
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

export function headingResolver<
  T extends { text: string; label?: string; id: string | null },
>(headings: T[]) {
  const anchors = new Map<string, T>();
  const exact = new Map<string, T>();
  const raw = new Map<string, T>();
  const normalized = new Map<string, T>();
  for (const heading of headings) {
    if (heading.id === null) continue;
    anchors.set(heading.id, heading);
    const label = heading.label ?? heading.text;
    const key = plain(label);
    if (!exact.has(label)) exact.set(label, heading);
    if (!raw.has(heading.text)) raw.set(heading.text, heading);
    if (!normalized.has(key)) normalized.set(key, heading);
  }
  return (name: string) =>
    anchors.get(name) ??
    exact.get(name) ??
    raw.get(name) ??
    normalized.get(plain(name));
}

// Keep source names available after folding and math rendering without exporting them.
export const renderedLabels = new WeakMap<
  Element,
  { text: string; label: string }
>();

export function renderedHeadingResolver(nodes: NodeListOf<HTMLElement>) {
  const headings = [...nodes]
    .filter((node) => !node.hasAttribute("data-board-column"))
    .map((node) => {
      const names = renderedLabels.get(node);
      if (names) return { node, ...names, id: node.id };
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
  const resolve = headingResolver(headings);
  return (name: string) => resolve(name)?.node;
}

export function renderedHeading(nodes: NodeListOf<HTMLElement>, name: string) {
  return renderedHeadingResolver(nodes)(name);
}
