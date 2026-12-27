/** Parts of a note that commands for its words leave as they are. */
import type { EditorState } from "@codemirror/state";
import { fenceBlocksOf } from "@/features/editor/extensions/fence-blocks";
import { frontmatterEnd } from "@/features/editor/extensions/live-preview-decorations";
import { inlineFormulas } from "@/features/formulas/formula";
import { LINK_DESTINATION } from "../../../shared/vault-links";

const TITLE = String.raw`(?:\s+"[^"\n]*")?`;
/** Stands for a part while the words around it change. */
const MASK = "\uE000";

/** Code, addresses and names of files, where each letter counts. */
export const LETTERS_COUNT = new RegExp(
  [
    MASK,
    "(`+)(?!`)[^\\n]*?[^`\\n]\\1(?!`)",
    String.raw`!\[\[[^[\]\n]+\]\]`,
    // The label of a link is part of the words.
    String.raw`\[\[[^[\]|\n]+(?:\||\]\])`,
    String.raw`\]\((?:${LINK_DESTINATION})${TITLE}\)`,
    String.raw`^ {0,3}\[[^\]^\n][^\]\n]*\]:[ \t]*(?:${LINK_DESTINATION})`,
    String.raw`\[\^[^\]\s]+\]`,
    String.raw`<(?:\/?[a-z]|!--)[^<>\n]*>`,
    String.raw`(?:https?:\/\/|www\.)[^\s<>]+`,
    String.raw`\$\$[\s\S]+?\$\$`,
    // The name of a paragraph, at its end.
    String.raw`[ \t]\^[\w-]+$`,
  ].join("|"),
  "gim",
);
/** Pictures, embeds and formulas, which hold no formatted words. */
export const NOT_WORDS = new RegExp(
  [
    MASK,
    String.raw`!\[\[[^[\]\n]+\]\]`,
    String.raw`!\[[^\]\n]*\](?:\((?:${LINK_DESTINATION})?${TITLE}\)|\[[^\]\n]*\])`,
    String.raw`\$\$[\s\S]+?\$\$`,
  ].join("|"),
  "g",
);

/** The kept parts in a range, in order and without overlaps. */
export function keptParts(
  state: EditorState,
  from: number,
  to: number,
  kept: RegExp,
) {
  const { doc } = state;
  const first = doc.lineAt(from);
  // A range can start or end inside a link, so whole lines are read.
  const text = doc.sliceString(first.from, doc.lineAt(to).to);
  const parts = [...text.matchAll(kept)].map((match) => ({
    from: first.from + match.index,
    to: first.from + match.index + match[0].length,
  }));
  let start = first.from;
  for (const line of text.split("\n")) {
    for (const formula of inlineFormulas(line))
      parts.push({ from: start + formula.from, to: start + formula.to });
    start += line.length + 1;
  }
  for (const { openLine, closeLine } of fenceBlocksOf(state))
    parts.push({
      from: doc.line(openLine).from,
      to: doc.line(closeLine ?? doc.lines).to,
    });
  parts.push({ from: 0, to: frontmatterEnd(doc) });
  const found: typeof parts = [];
  for (const part of parts.sort((a, b) => a.from - b.from)) {
    const own = {
      from: Math.max(part.from, from, found.at(-1)?.to ?? from),
      to: Math.min(part.to, to),
    };
    if (own.from < own.to) found.push(own);
  }
  return found;
}

/** Changes the words of a range and puts the parts between them back. */
export function changeWords(
  state: EditorState,
  { from, to }: { from: number; to: number },
  kept: RegExp,
  change: (text: string) => string,
): string {
  const parts = keptParts(state, from, to, kept);
  const masked = [];
  let at = from;
  for (const part of parts) {
    masked.push(state.sliceDoc(at, part.from), MASK);
    at = part.to;
  }
  masked.push(state.sliceDoc(at, to));
  const texts = parts.map((part) => state.sliceDoc(part.from, part.to));
  return change(masked.join("")).replaceAll(MASK, () => texts.shift() ?? "");
}

/** Whether a range lies in one kept part, so that it is meant itself. */
export function isInKeptPart(
  state: EditorState,
  { from, to }: { from: number; to: number },
  kept: RegExp,
): boolean {
  const [part] = keptParts(state, from, to, kept);
  return part?.from === from && part.to === to;
}
