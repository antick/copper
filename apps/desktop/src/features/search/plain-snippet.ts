import { BLOCK_ID, wikiLinkLabel } from "../../../shared/note-syntax";

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .trim();

/** Whether two names read the same, such as `my-note` and `My note`. */
export const sameName = (a: string, b: string) => plain(a) === plain(b);

/** The words of a snippet, without Markdown marks and the note's own title. */
export function plainSnippet(snippet: string, title: string): string {
  const lines = snippet.trimStart().split(/\r?\n/);
  const heading = /^#{1,6}\s+(.*)$/.exec(lines[0] ?? "")?.[1];
  if (heading !== undefined && sameName(heading, title)) lines.shift();
  return lines
    .map((line) =>
      line
        .replace(/^\s*(?:#{1,6}\s+|(?:>\s?)+|(?:[-*+]|\d+[.)])\s+)/, "")
        .replace(/^\[[ xX]\]\s+/, "")
        .replace(/^\[![a-z-]+\][+-]?\s*/i, "")
        .replace(/^\s*(?:`{3,}|~{3,}).*$/, "")
        .replace(/^[\s|:-]+$/, "")
        // Names of paragraphs are only for links.
        .replace(BLOCK_ID, ""),
    )
    .filter((line) => line.trim())
    .join(" ")
    .replace(/!\[[^\]]*\]\([^)]*\)|!\[\[[^\]]*\]\]/g, "")
    .replace(/\[\[([^\]]+)\]\]/g, (_, inner: string) => wikiLinkLabel(inner))
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s*\[(?:due|priority)::[^\]]*\]/gi, "")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
