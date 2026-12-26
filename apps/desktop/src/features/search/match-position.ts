import { searchTerms } from "../../../shared/search-terms";

// SQLite's default unicode61 tokenizer folds Latin accents. Keep a map only
// where folding changes the length, so selections retain the original spelling.
function fold(text: string) {
  const offsets: { end: number; delta: number }[] = [];
  let delta = 0;
  const folded = text.replace(
    /(?:[a-zA-Z]\p{M}+|(?![a-zA-Z])\p{Script=Latin}\p{M}*)/gu,
    (letter, at) => {
      const plain = letter.normalize("NFD").replace(/\p{M}/gu, "");
      if (plain.length !== letter.length) {
        delta += letter.length - plain.length;
        offsets.push({ end: at + letter.length - delta, delta });
      }
      return plain;
    },
  );
  offsets.reverse();
  function original(index: number) {
    return index + (offsets.find((entry) => entry.end <= index)?.delta ?? 0);
  }
  return { folded, original };
}

/** Try the phrase first, then the prefix terms used by Vault search. */
export function matchPosition(
  text: string,
  query: string,
  mode: "phrase" | "phrase-or-term" = "phrase-or-term",
) {
  const from =
    /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text)?.[0]
      .length ?? 0;
  const boundary = "(?<![\\p{L}\\p{N}\\p{M}\\p{Co}])";
  const term = fold(query.trim()).folded;
  const { folded, original } = fold(text.slice(from));
  const tokens = mode === "phrase" ? [] : searchTerms(term);
  for (const part of new Set([term, ...tokens])) {
    if (!part) continue;
    const words = part.match(/[\p{L}\p{N}\p{M}\p{Co}]+/gu);
    const literal = part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const prefix = /^[\p{L}\p{N}\p{Co}]/u.test(part) ? boundary : "";
    const pattern = words?.join("[^\\p{L}\\p{N}\\p{M}\\p{Co}]+");
    const match =
      new RegExp(prefix + literal, "iu").exec(folded) ??
      (pattern && new RegExp(boundary + pattern, "iu").exec(folded));
    if (match) {
      const start = original(match.index);
      return {
        from,
        at: from + start,
        length: original(match.index + match[0].length) - start,
      };
    }
  }
  return { from, at: -1, length: 0 };
}
