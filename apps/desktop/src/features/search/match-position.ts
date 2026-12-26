/** Prefer the phrase, then a matching prefix for the index's OR search. */
export function matchPosition(text: string, query: string) {
  const from =
    /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text)?.[0]
      .length ?? 0;
  const term = query.trim();
  const body = text.slice(from);
  const target = body.toLowerCase();
  const at = term ? target.indexOf(term.toLowerCase()) : -1;
  if (at >= 0) return { from, at: from + at, length: term.length };
  const tokens = term.match(/[\p{L}\p{M}\p{N}_-]+/gu) ?? [];
  for (const token of tokens) {
    const start = target.indexOf(token.toLowerCase());
    if (start >= 0) return { from, at: from + start, length: token.length };
  }
  return { from, at: -1, length: 0 };
}
