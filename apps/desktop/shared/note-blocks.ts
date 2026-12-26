import MarkdownIt from "markdown-it";
import { BLOCK_ID, commentBlocks } from "./note-syntax";

export interface NoteParagraph {
  /** Zero-based lines, with the last one included. */
  from: number;
  to: number;
  /** The text as written, without its block id. */
  text: string;
  id?: string;
}

const parser = new MarkdownIt().disable("inline").use(commentBlocks);

/** Paragraphs and list items of a note. Headings and code are not among them. */
export function noteParagraphs(source: string): NoteParagraph[] {
  if (!source.trim()) return [];
  const tokens = parser.parse(source, {});
  return tokens.flatMap((token, index) => {
    if (token.type !== "paragraph_open" || !token.map) return [];
    const written = tokens[index + 1]?.content ?? "";
    const id = BLOCK_ID.exec(written);
    const text = (id ? written.slice(0, id.index) : written).trim();
    return text
      ? [
          {
            from: token.map[0],
            to: token.map[1] - 1,
            text,
            ...(id ? { id: id[1] } : {}),
          },
        ]
      : [];
  });
}

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;

/** Six letters or digits that no paragraph of the note uses. */
export function newBlockId(source: string, random = Math.random): string {
  for (;;) {
    const id = Array.from({ length: 6 }, () =>
      Math.floor(random() * 36).toString(36),
    ).join("");
    if (!source.includes(`^${id}`)) return id;
  }
}

/**
 * Names a paragraph so that links can lead to it. Fails when the paragraph is
 * no longer in the note. The one nearest to `line` of the body is meant.
 */
export function withBlockId(
  source: string,
  paragraph: Pick<NoteParagraph, "text" | "from">,
  newId = newBlockId(source),
): { id: string; contents: string; at?: number } {
  const start = FRONTMATTER.exec(source)?.[0].length ?? 0;
  const body = source.slice(start);
  const found = noteParagraphs(body)
    .filter(({ text }) => text === paragraph.text)
    .sort(
      (a, b) =>
        Math.abs(a.from - paragraph.from) - Math.abs(b.from - paragraph.from),
    )[0];
  if (!found) throw new Error("This paragraph changed. Nothing was written.");
  if (found.id) return { id: found.id, contents: source };
  const lines = body.split("\n");
  const at =
    start +
    lines
      .slice(0, found.to + 1)
      .reduce((length, line) => length + line.length + 1, -1);
  // Spaces and a carriage return stay at the end of the line.
  const end = source.slice(0, at).replace(/[ \t\r]+$/, "").length;
  return {
    id: newId,
    contents: `${source.slice(0, end)} ^${newId}${source.slice(end)}`,
    at: end,
  };
}
