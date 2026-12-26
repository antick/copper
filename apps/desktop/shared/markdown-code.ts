/** Changes Markdown text while leaving the code in it alone. */

/**
 * Says for each line in turn whether it belongs to a fenced code block, its
 * fences included. A block ends only at a bare fence of the same character
 * that is at least as long as the one that opened it.
 */
export function fenceTracker(): (line: string) => boolean {
  let open = "";
  return (line) => {
    const match = /^\s*(?:>\s*)*(`{3,}|~{3,})(.*?)\r?$/.exec(line);
    const [, marker = "", rest = ""] = match ?? [];
    if (open) {
      if (marker.startsWith(open) && !rest.trim()) open = "";
      return true;
    }
    // Backticks later on the line make it inline code.
    if (!marker || (marker.startsWith("`") && rest.includes("`"))) return false;
    open = marker;
    return true;
  };
}

/**
 * Index of the first line after a note's properties. It is 0 when there are
 * none, also when a divider that nothing closes is the first line.
 */
export function bodyStart(lines: readonly string[]): number {
  if (!/^---\s*$/.test(lines[0] ?? "")) return 0;
  const end = lines.findIndex(
    (line, index) => index > 0 && /^(?:---|\.\.\.)\s*$/.test(line),
  );
  return end + 1;
}

/** Applies `change` to the text between fenced code blocks. */
export function mapOutsideFences(
  markdown: string,
  change: (text: string) => string,
): string {
  const inFence = fenceTracker();
  const parts: string[] = [];
  let text: string[] = [];
  const flush = () => {
    if (text.length) parts.push(change(text.join("\n")));
    text = [];
  };
  for (const line of markdown.split("\n")) {
    if (inFence(line)) {
      flush();
      parts.push(line);
    } else text.push(line);
  }
  flush();
  return parts.join("\n");
}

const inlineCode = /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g;

/** Preserve line and character offsets for callers that cite the original Markdown. */
export function maskInlineCode(text: string) {
  return text.replace(inlineCode, (span) =>
    span.replace(/[^\r\n]+/g, (part) => " ".repeat(part.length)),
  );
}

/** Applies `change` to the text around inline code spans. */
export function mapOutsideInlineCode(
  text: string,
  change: (text: string) => string,
): string {
  let result = "";
  let at = 0;
  for (const match of text.matchAll(inlineCode)) {
    result += change(text.slice(at, match.index)) + match[0];
    at = match.index + match[0].length;
  }
  return result + change(text.slice(at));
}
