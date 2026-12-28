import { bodyStart, fenceTracker } from "../../../shared/markdown-code";

export interface Sentence {
  /** Its place in the Markdown. */
  from: number;
  to: number;
  /** One-based line where it starts. */
  line: number;
  /** What is said, without marks, formulas and addresses. */
  text: string;
  /** All words of its paragraph, and which of them are its own. */
  words: readonly string[];
  first: number;
  count: number;
}

const LETTER = /[\p{L}\p{N}]/u;
/** Scripts without spaces count each letter as a word. */
const ALONE =
  "\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\p{sc=Thai}\\p{sc=Lao}\\p{sc=Khmer}\\p{sc=Myanmar}";
export const WORD = new RegExp(
  `[${ALONE}]|(?:(?![${ALONE}])[\\p{L}\\p{N}])+`,
  "gu",
);

/** Voices stop or lose their place in very long texts. */
const LONGEST = 220;

/** Text that knows for each letter where it was in the Markdown. */
interface Spoken {
  text: string;
  at: number[];
}

/** Keeps one group of each match, or nothing of it. A group needs the `d`. */
function keep({ text, at }: Spoken, pattern: RegExp, group = 0): Spoken {
  let next = "";
  const places: number[] = [];
  let last = 0;
  const add = (from: number, to: number) => {
    next += text.slice(from, to);
    for (let index = from; index < to; index++) places.push(at[index]);
  };
  for (const match of text.matchAll(pattern)) {
    add(last, match.index);
    const kept = group ? match[group] : undefined;
    // The same text can also stand in the address of a link.
    const place = match.indices?.[group];
    if (kept && place) add(...place);
    last = match.index + match[0].length;
  }
  add(last, text.length);
  return { text: next, at: places };
}

const INLINE: [RegExp, number?][] = [
  [/<!--[\s\S]*?-->|%%[\s\S]*?%%/g],
  // Embeds, pictures and marks of footnotes.
  [/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)|\[\^[^\]]+\]/g],
  // Formulas. A price is followed by a digit or a space.
  [/\$\$[\s\S]*?\$\$|\$(?![\s$])[^$\n]*?[^\s\\$]\$(?!\d)/g],
  // Dates and other fields of a to-do.
  [/\[[\w -]+::[^\]]*\]/g],
  [/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/dg, 1],
  [/\[([^\]]*)\]\((?:<[^>]*>|[^)]*)\)/dg, 1],
  [/<?https?:\/\/[^\s>)]+>?/g],
  [/<\/?[a-z][^>]*>/gi],
  [/`+([^`]+)`+/dg, 1],
  [/ \^[\w-]+(?=\s*$)/g],
  [/(?<!\\)(?:\*+|~~|==)/g],
  [/(?<![\p{L}\p{N}\\])_+|(?<!\\)_+(?![\p{L}\p{N}])/gu],
  [/\\([!-/:-@[-`{-~])/dg, 1],
];

const LIST = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[^\]]\]\s+)?/;
const HEADING = /^\s{0,3}#{1,6}\s+/;
const QUOTE = /^\s*(?:>\s?)+(?:\[![\w-]+\][+-]?\s*)?/;
const RULE = /^\s*(?:(?:[-*_]\s*){3,}|=+\s*)$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const DEFINITION = /^\s*\[(?!\^)[^\]]+\]:\s/;
const FOOTNOTE = /^\s*\[\^[^\]]+\]:\s*/;

/** Parts of the text that are read without a break between them. */
function blocksOf(source: string): Spoken[] {
  const lines = source.split("\n");
  const start = bodyStart(lines);
  const inFence = fenceTracker();
  const blocks: Spoken[] = [];
  let block: Spoken | undefined;
  let formula = false;
  let place = 0;
  lines.forEach((line, number) => {
    const from = place;
    place += line.length + 1;
    if (number < start) return;
    const code = inFence(line);
    // `$$` on a line of its own opens and closes a formula.
    const fence = !code && /^\s*(?:>\s*)*\$\$(?!.*\$\$\s*$)/.test(line);
    const wasFormula = formula;
    if (fence || (formula && /\$\$\s*$/.test(line))) formula = !formula;
    if (
      code ||
      fence ||
      wasFormula ||
      !line.trim() ||
      RULE.test(line) ||
      TABLE_RULE.test(line) ||
      DEFINITION.test(line)
    ) {
      block = undefined;
      return;
    }
    const lead = /^\s*/.exec(line)?.[0].length ?? 0;
    let cut = lead;
    const quote = QUOTE.exec(line)?.[0].length ?? 0;
    const rest = line.slice(quote);
    const mark =
      HEADING.exec(rest)?.[0] ??
      LIST.exec(rest)?.[0] ??
      FOOTNOTE.exec(line)?.[0];
    cut = Math.max(cut, quote + (mark?.length ?? 0));
    const table = /^\s*\|/.test(rest);
    const callout = line.slice(0, quote).includes("[!");
    const alone = Boolean(mark) || table || callout;
    if (alone) block = undefined;
    if (!block) {
      block = { text: "", at: [] };
      blocks.push(block);
    } else {
      block.text += " ";
      block.at.push(from - 1);
    }
    for (let index = cut; index < line.length; index++) {
      const letter = line[index];
      // Cells get a short break.
      block.text +=
        table && letter === "|" && line[index - 1] !== "\\"
          ? index > cut + 1 && index < line.trimEnd().length - 1
            ? ","
            : " "
          : letter;
      block.at.push(from + index);
    }
    // A heading does not run on into the text below it.
    if (table || callout || HEADING.test(rest)) block = undefined;
  });
  return blocks;
}

/** Cuts a long sentence at a comma or a space. */
function pieces(text: string): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > LONGEST) {
    const head = rest.slice(0, LONGEST);
    const comma = Math.max(
      ...[",", ";", ":", "，", "、", "；"].map((sign) =>
        head.lastIndexOf(sign),
      ),
    );
    const space = head.lastIndexOf(" ");
    const end =
      comma > LONGEST / 3 ? comma + 1 : space > 0 ? space + 1 : LONGEST;
    parts.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  return [...parts, rest];
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "sentence" });

/** The sentences of a note. Properties, code and formulas are left out. */
export function spokenSentences(source: string): Sentence[] {
  const sentences: Sentence[] = [];
  let line = 1;
  let counted = 0;
  for (const block of blocksOf(source)) {
    const { text, at } = INLINE.reduce(
      (now, [pattern, group]) => keep(now, pattern, group),
      block,
    );
    let place = 0;
    const words: string[] = [];
    const parts = [...segmenter.segment(text)].flatMap(({ segment }) =>
      pieces(segment),
    );
    for (const part of parts) {
      const start = place + part.length - part.trimStart().length;
      const end = place + part.trimEnd().length;
      place += part.length;
      if (!LETTER.test(part)) continue;
      const own = part.match(WORD) ?? [];
      const from = at[start];
      for (; counted < from; counted++) if (source[counted] === "\n") line++;
      sentences.push({
        from,
        to: at[end - 1] + 1,
        line,
        text: text.slice(start, end).replace(/\s+/g, " ").replaceAll(" ,", ","),
        words,
        first: words.length,
        count: own.length,
      });
      words.push(...own);
    }
  }
  return sentences;
}
