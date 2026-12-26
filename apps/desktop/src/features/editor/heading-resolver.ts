import MarkdownIt from "markdown-it";

const markdown = new MarkdownIt();

/** Match the text a reader sees, excluding delimiters and link destinations. */
function visibleLabel(source: string, env: Record<string, unknown>) {
  const tokens = markdown.parseInline(source, env)[0]?.children ?? [];
  return tokens
    .filter((token) => token.type === "text" || token.type === "code_inline")
    .map((token) => token.content)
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

export function headingResolver<T extends { text: string; id?: string }>(
  headings: T[],
  source?: string,
) {
  // Definitions may follow the headings. Collect them once without rendering the body.
  const env = {};
  if (source) markdown.block.parse(source, markdown, env, []);
  const used = new Set<string>();
  const anchors = new Map<string, T>();
  const exact = new Map<string, T>();
  const normalized = new Map<string, T>();
  for (const heading of headings) {
    anchors.set(
      heading.id ?? headingId(visibleLabel(heading.text, env), used),
      heading,
    );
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
