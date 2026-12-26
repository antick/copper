import { tex } from "@mdit/plugin-tex";
import MarkdownIt from "markdown-it";
import { commentBlocks } from "./note-syntax";
import { findBoards, withoutBoardMarks } from "./task-board";

// Use the same dollar-delimited blocks as the reader's KaTeX plugin.
// This parser only scans tokens and never typesets the equations.
const blocks = new MarkdownIt()
  .use(tex, { render: (source: string) => source })
  .use(commentBlocks)
  .disable("inline");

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
  parser: typeof blocks,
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

/** Keep original zero-based lines and defer inline parsing to the renderer. */
export function headingBlocks(
  source: string,
  env: Record<string, unknown> = {},
) {
  const tokens = parseNote(blocks, source, env);
  return tokens.flatMap((token, index) => {
    if (token.type !== "heading_open" || !token.map) return [];
    const column = token.attrGet(BOARD_COLUMN) !== null;
    return [
      {
        line: token.map[0],
        level: Number(token.tag[1]),
        text: tokens[index + 1].content,
        column,
        title: !column && index === 0 && token.tag === "h1",
      },
    ];
  });
}
