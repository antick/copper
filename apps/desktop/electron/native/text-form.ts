const BOM = "\uFEFF";
const ENDING = /\r\n|\r|\n/g;

/** The text as the editor works with it: `\n` endings and no byte order mark. */
export function plainForm(text: string): string {
  const body = text.startsWith(BOM) ? text.slice(1) : text;
  return body.includes("\r") ? body.replace(ENDING, "\n") : body;
}

function linesOf(text: string) {
  const lines = text.split(/\r\n|\r|\n/);
  return { lines, ends: text.match(ENDING) ?? [] };
}

/**
 * Writes changed text the way the file was written before: with its byte order
 * mark and line endings. In a file that mixes endings, unchanged lines keep
 * their own and new ones get the most common one.
 */
export function keepForm(previous: string, next: string): string {
  const mark = previous.startsWith(BOM) ? BOM : "";
  const before = mark ? previous.slice(1) : previous;
  const after = next.startsWith(BOM) ? next.slice(1) : next;
  if (!before.includes("\r"))
    return mark || next.startsWith(BOM) ? BOM + after : after;
  const old = linesOf(before);
  const counts = new Map<string, number>();
  for (const end of old.ends) counts.set(end, (counts.get(end) ?? 0) + 1);
  const common = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  if (counts.size === 1) return mark + after.replace(ENDING, common);
  const { lines } = linesOf(after);
  const limit = Math.min(old.lines.length, lines.length);
  let head = 0;
  while (head < limit && old.lines[head] === lines[head]) head++;
  let tail = 0;
  while (
    tail < limit - head &&
    old.lines[old.lines.length - 1 - tail] === lines[lines.length - 1 - tail]
  )
    tail++;
  const shift = old.lines.length - lines.length;
  return (
    mark +
    lines
      .map((line, at) => {
        if (at === lines.length - 1) return line;
        const own =
          at < head
            ? old.ends[at]
            : at >= lines.length - tail
              ? old.ends[at + shift]
              : undefined;
        return line + (own ?? common);
      })
      .join("")
  );
}
