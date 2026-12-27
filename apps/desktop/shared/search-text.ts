import { foldText } from "./find-lines";
import { UNSPACED } from "./unspaced";

const RUN = new RegExp(`[${UNSPACED}][${UNSPACED}\\p{M}]*`, "gu");
const LETTER = /\P{M}\p{M}*/gu;

/**
 * Text for the index. A run of letters without spaces is stored as overlapping
 * pairs, so a word in the middle of a sentence can be found without a dictionary.
 */
export function indexText(text: string): string {
  return text.replace(RUN, (run) => {
    const letters = run.match(LETTER) ?? [run];
    const pairs = letters.map((letter, at) => letter + (letters[at + 1] ?? ""));
    return ` ${pairs.join(" ")} `;
  });
}

/** One word or phrase as the index stores it, for a full-text query. */
export function indexQuery(text: string, exact = false): string {
  let last = "";
  const stored = text.replace(RUN, (run, at: number) => {
    const letters = run.match(LETTER) ?? [run];
    const ends = at + run.length === text.length;
    if (letters.length === 1) {
      if (ends) last = "*";
      return ` ${run} `;
    }
    if (ends) last = "none";
    return ` ${letters
      .slice(0, -1)
      .map((letter, index) => letter + letters[index + 1])
      .join(" ")} `;
  });
  // A Latin word may still be unfinished. A pair of letters is complete.
  const open = last ? last === "*" : !exact;
  return `"${stored.replaceAll('"', " ").trim()}"${open ? "*" : ""}`;
}

/**
 * The part of a word that its forms share. It covers common endings of English
 * and the plurals of Romance languages, and leaves other words as they are.
 */
export function wordStem(word: string): string {
  const text = foldText(word);
  if (!/^[a-z]{4,}$/.test(text)) return text;
  const vowel = (part: string) => part.length > 2 && /[aeiouy]/.test(part);
  const single = (part: string) =>
    /([bdfgmnprt])\1$/.test(part) ? part.slice(0, -1) : part;
  let stem = text;
  if (/ies$/.test(stem)) stem = `${stem.slice(0, -3)}y`;
  else if (/(?:s|x|z|ch|sh)es$/.test(stem)) stem = stem.slice(0, -2);
  else if (/[^su]s$/.test(stem) && !/is$/.test(stem)) stem = stem.slice(0, -1);
  if (/ied$/.test(stem)) stem = `${stem.slice(0, -3)}y`;
  else if (/[^e]ed$/.test(stem) && vowel(stem.slice(0, -2)))
    stem = single(stem.slice(0, -2));
  else if (/ing$/.test(stem) && vowel(stem.slice(0, -3)))
    stem = single(stem.slice(0, -3));
  return stem.length > 3 || text.length > stem.length + 1
    ? stem.replace(/e$/, "")
    : stem;
}
