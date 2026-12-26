/**
 * Markdown that notes add to the standard: wiki links and embeds, highlights,
 * hidden comments, block ids and a few tags without attributes.
 */

import type { MarkdownIt } from "markdown-it";
import { wikiLinkParts } from "./note-links";

export const IMAGE_FILE = /\.(?:png|jpe?g|gif|webp|svg|avif)$/i;
/** Three or more characters, so that `x ^2` at the end of a line stays. */
export const BLOCK_ID = /(?:^|\s)\^([A-Za-z0-9][A-Za-z0-9-]{2,})\s*$/;
const TAGS = /^<(kbd|sub|sup|mark)>/i;
const BREAK = /^<br[ \t]*\/?>/i;

/** What a wiki link shows: its label, or the name of its note or heading. */
export function wikiLinkLabel(inner: string): string {
  const { note, heading, label } = wikiLinkParts(inner);
  if (label?.trim()) return label.trim();
  const name = note.split("/").at(-1) ?? note;
  return (
    name.replace(/\.(?:md|markdown)$/i, "").trim() ||
    heading.replace(/^#+\^?/, "").trim()
  );
}

/** Leaves out comments that take whole lines. Lines keep their numbers. */
export function commentBlocks(parser: MarkdownIt) {
  parser.block.ruler.before(
    "fence",
    "note_comment",
    (state, start, end, silent) => {
      if (state.sCount[start] - state.blkIndent >= 4) return false;
      const line = (at: number) =>
        state.src.slice(state.bMarks[at] + state.tShift[at], state.eMarks[at]);
      const first = line(start).trimEnd();
      if (!first.startsWith("%%")) return false;
      let last = start;
      if (first.length > 3 && first.indexOf("%%", 2) >= 0) {
        // Text after the comment makes it part of a paragraph.
        if (first.indexOf("%%", 2) !== first.length - 2) return false;
      } else {
        do last += 1;
        while (last < end && !line(last).trimEnd().endsWith("%%"));
        // Without an end the marks are text.
        if (last >= end) return false;
      }
      if (!silent) state.line = last + 1;
      return true;
    },
    { alt: ["paragraph", "blockquote", "list"] },
  );
}

export function noteSyntax(parser: MarkdownIt) {
  commentBlocks(parser);
  const { ruler } = parser.inline;

  ruler.before("link", "note_wiki", (state, silent) => {
    const embed = state.src.startsWith("![[", state.pos);
    if (!embed && !state.src.startsWith("[[", state.pos)) return false;
    const start = state.pos + (embed ? 3 : 2);
    const end = state.src.indexOf("]]", start);
    if (end < 0 || end + 2 > state.posMax) return false;
    const inner = state.src.slice(start, end);
    if (!inner.trim() || /[[\]\n]/.test(inner)) return false;
    const { note, heading, label } = wikiLinkParts(inner);
    if (!note && !heading) return false;
    if (!silent) {
      if (embed && IMAGE_FILE.test(note)) {
        const image = state.push("image", "img", 0);
        const name = note.split("/").at(-1) ?? note;
        // `![[map.png|300]]` only sets a width.
        const width = /^\s*\d{2,4}(?:x\d{1,4})?\s*$/.test(label ?? "");
        image.content = label
          ? width
            ? `${name}|${label.trim()}`
            : label.trim()
          : name;
        image.attrSet("src", encodeURI(note));
        image.children = [];
      } else {
        const open = state.push("wiki_open", "a", 1);
        open.attrSet("href", "#");
        open.attrSet("class", "wiki-link");
        open.attrSet("data-wiki", note + heading);
        if (embed) open.attrSet("data-embed", "");
        state.push("text", "", 0).content = wikiLinkLabel(inner);
        state.push("wiki_close", "a", -1);
      }
    }
    state.pos = end + 2;
    return true;
  });

  /** Reads what is between two marks as Markdown of its own. */
  const wrap = (
    state: Parameters<Parameters<typeof ruler.push>[1]>[0],
    tag: string,
    from: number,
    to: number,
    after: number,
  ) => {
    const max = state.posMax;
    state.push(`${tag}_open`, tag, 1);
    state.pos = from;
    state.posMax = to;
    state.md.inline.tokenize(state);
    state.push(`${tag}_close`, tag, -1);
    state.pos = after;
    state.posMax = max;
  };

  ruler.before("emphasis", "note_highlight", (state, silent) => {
    if (!state.src.startsWith("==", state.pos)) return false;
    const from = state.pos + 2;
    if (/[\s=]/.test(state.src[from] ?? " ")) return false;
    const to = state.src.indexOf("==", from + 1);
    if (to < 0 || to + 2 > state.posMax || /\s/.test(state.src[to - 1]))
      return false;
    if (silent) state.pos = to + 2;
    else wrap(state, "mark", from, to, to + 2);
    return true;
  });

  ruler.before("emphasis", "note_comment", (state, silent) => {
    if (!state.src.startsWith("%%", state.pos)) return false;
    const end = state.src.indexOf("%%", state.pos + 2);
    if (end < 0 || end + 2 > state.posMax) return false;
    if (!silent && !state.pending.trim()) state.pending = "";
    state.pos = end + 2;
    return true;
  });

  ruler.before("html_inline", "note_tags", (state, silent) => {
    const rest = state.src.slice(state.pos, state.posMax);
    const line = BREAK.exec(rest);
    if (line) {
      if (!silent) state.push("hardbreak", "br", 0);
      state.pos += line[0].length;
      return true;
    }
    const open = TAGS.exec(rest);
    if (!open) return false;
    const tag = open[1].toLowerCase();
    const close = rest.toLowerCase().indexOf(`</${tag}>`, open[0].length);
    if (close < 0) return false;
    const after = state.pos + close + tag.length + 3;
    if (silent) state.pos = after;
    else wrap(state, tag, state.pos + open[0].length, state.pos + close, after);
    return true;
  });

  // `text ^id` names its paragraph. Links use the name and readers don't see it.
  parser.core.ruler.after("inline", "note_block_ids", (state) => {
    state.tokens.forEach((token, index) => {
      const last = token.type === "inline" ? token.children?.at(-1) : undefined;
      if (last?.type !== "text") return;
      const id = BLOCK_ID.exec(last.content);
      if (!id) return;
      last.content = last.content.slice(0, id.index);
      const before = token.children?.at(-2);
      if (!last.content && before?.type === "softbreak") token.children?.pop();
      // The paragraph of a short list item is not drawn, so its item is named.
      const paragraph = state.tokens[index - 1];
      const block = paragraph?.hidden ? state.tokens[index - 2] : paragraph;
      if (block?.nesting === 1) block.attrSet("data-block", id[1]);
    });
  });
}
