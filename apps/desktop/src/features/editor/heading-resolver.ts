import MarkdownIt from "markdown-it";
import { findBoards, withoutBoardMarks } from "../../../shared/task-board";

const markdown = new MarkdownIt();
const blocks = new MarkdownIt().disable("inline");

export const BOARD_COLUMN = "data-board-column";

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
export function parseNote(
  parser: typeof markdown,
  source: string,
  env: Record<string, unknown>,
) {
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

/** Scan blocks once so even later link definitions are available to heading labels. */
export function markdownHeadings(source: string) {
  const env = {};
  const tokens = parseNote(blocks, source, env);
  const ids = new Set<string>();
  return tokens.flatMap((token, index) => {
    if (token.type !== "heading_open" || !token.map) return [];
    const text = tokens[index + 1].content;
    const label = visibleLabel(text, env);
    const column = token.attrGet(BOARD_COLUMN) !== null;
    return [
      {
        line: token.map[0],
        level: Number(token.tag[1]),
        text,
        label,
        id: column ? null : headingId(label, ids),
        title: !column && index === 0 && token.tag === "h1",
      },
    ];
  });
}

/** Match the text a reader sees, excluding delimiters and link destinations. */
function visibleLabel(source: string, env: Record<string, unknown>) {
  const tokens = markdown.parseInline(source, env)[0]?.children ?? [];
  return tokens
    .map(({ type, content }) => {
      if (type === "softbreak" || type === "hardbreak") return "\n";
      return type === "text" || type === "code_inline" ? content : "";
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
