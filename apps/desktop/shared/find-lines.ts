/** Finds lines of text for Vault search. */
import { startsUnspaced, UNSPACED } from "./unspaced";

/** Lower case without accents. Every letter keeps its place. */
export function foldText(text: string): string {
  return text
    .replace(/[^\p{ASCII}]/gu, (letter) => {
      const [plain = letter] = letter.normalize("NFD");
      return plain.length === letter.length ? plain : letter;
    })
    .replace(/[^\p{ASCII}]|[A-Z]/gu, (letter) => {
      const lower = letter.toLowerCase();
      return lower.length === letter.length ? lower : letter;
    });
}

export interface LineMatch {
  /** Zero-based line of the text. */
  line: number;
  /** Columns of the match in its line. */
  from: number;
  to: number;
}

export interface FoundLines {
  matches: LineMatch[];
  total: number;
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NO_WORD_BEFORE = "(?<![\\p{L}\\p{N}\\p{M}_])";
const NO_WORD_AFTER = "(?![\\p{L}\\p{N}\\p{M}_])";

export interface SearchOptions {
  matchCase?: boolean;
  wholeWord?: boolean;
  pattern?: boolean;
}

export const isExact = ({ matchCase, wholeWord, pattern }: SearchOptions) =>
  Boolean(matchCase || wholeWord || pattern);

/**
 * Other tools allow a backslash before any sign, such as `\-`. The strict mode
 * that reads whole letters does not, so those that change nothing are left out.
 */
function withoutIdleEscapes(pattern: string): string {
  let inSet = false;
  return pattern.replace(/\\([\s\S])|[[\]]/g, (part, letter?: string) => {
    if (letter === undefined) {
      inSet = part === "[";
      return part;
    }
    const needed =
      /[\p{L}\p{N}^$\\.*+?()[\]{}|/]/u.test(letter) ||
      (inSet && letter === "-");
    return needed ? part : letter;
  });
}

/** The expression for an exact search. Throws when a pattern is not valid. */
export function searchExpression(
  query: string,
  options: SearchOptions,
): RegExp {
  const source = options.pattern
    ? withoutIdleEscapes(query)
    : escaped(query.trim());
  return new RegExp(
    options.wholeWord
      ? `${NO_WORD_BEFORE}(?:${source})${NO_WORD_AFTER}`
      : source,
    options.matchCase ? "gu" : "giu",
  );
}

/** Beside a language without spaces, a word has no space of its own either. */
const WORD_STARTS = `(?:(?<=[${UNSPACED}])|${NO_WORD_BEFORE})`;
const WORD_ENDS = `(?:(?=[${UNSPACED}])|${NO_WORD_AFTER})`;

/**
 * One word in any of its forms. Words of languages without spaces can start
 * anywhere, and the first form may still be the start of a longer word.
 */
function wordExpression(forms: readonly string[]): RegExp {
  return new RegExp(
    forms
      .map((form, at) => {
        const word = escaped(foldText(form).trim()).replace(/\s+/g, "\\s+");
        if (startsUnspaced(form)) return word;
        return `${WORD_STARTS}${word}${at ? WORD_ENDS : ""}`;
      })
      .join("|"),
    "u",
  );
}

/** Lines that contain search terms, best ones only when some have them all. */
export function findTermLines(
  text: string,
  terms: readonly (string | readonly string[])[],
  limit: number,
): FoundLines {
  const expressions = terms.map((term) =>
    wordExpression(typeof term === "string" ? [term] : term),
  );
  let best = 1;
  let matches: LineMatch[] = [];
  let total = 0;
  text.split("\n").forEach((written, line) => {
    const folded = foldText(written);
    let first: LineMatch | undefined;
    let count = 0;
    for (const expression of expressions) {
      const match = expression.exec(folded);
      if (!match) continue;
      count++;
      if (!first || match.index < first.from)
        first = {
          line,
          from: match.index,
          to: match.index + match[0].length,
        };
    }
    if (!first || count < best) return;
    if (count > best) {
      best = count;
      matches = [];
      total = 0;
    }
    total++;
    if (matches.length < limit) matches.push(first);
  });
  return { matches, total };
}

const SHOWN = 150;
const BEFORE = 45;

/** Part of a line around its match, with the place of the match in it. */
export function lineExcerpt(line: string, from: number, to: number) {
  const lead = line.length - line.trimStart().length;
  let start = Math.min(lead, from);
  if (from - start > BEFORE + 20) {
    const space = line.indexOf(" ", from - BEFORE);
    start = space >= 0 && space < from ? space + 1 : from;
  }
  const text = line.slice(start, start + SHOWN).trimEnd();
  const cut = start > lead ? "…" : "";
  const end = start + text.length < line.trimEnd().length ? "…" : "";
  return {
    text: `${cut}${text}${end}`,
    from: from - start + cut.length,
    to: Math.min(to - start, text.length) + cut.length,
  };
}

/** A match as Vault search shows it, with its place in the line. */
export const linePassage = (line: string, from: number, to: number) => ({
  ...lineExcerpt(line, from, to),
  match: line.slice(from, to),
  column: from,
});
