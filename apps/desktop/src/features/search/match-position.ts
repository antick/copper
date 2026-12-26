/** Prefer the phrase, then a matching prefix for the index's OR search. */
export function matchPosition(text: string, query: string) {
  const from =
    /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text)?.[0]
      .length ?? 0;
  const term = query.trim();
  const body = text.slice(from);
  const tokens = term.match(/[\p{L}\p{M}\p{N}_-]+/gu) ?? [];
  // Case conversion can expand a character. Keep offsets in the original body.
  for (const part of new Set([term, ...tokens])) {
    if (!part) continue;
    const literal = part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp(literal, "iu").exec(body);
    if (match) return { from, at: from + match.index, length: match[0].length };
  }
  return { from, at: -1, length: 0 };
}
