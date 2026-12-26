const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const WORDS_PER_MINUTE = 220;

/** Words of a note or a selection, without properties. */
export function countWords(text: string): number {
  return text.replace(FRONTMATTER, "").match(WORD)?.length ?? 0;
}

export const readingMinutes = (words: number) =>
  Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
