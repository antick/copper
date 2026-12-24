/** Changes Markdown text while leaving the code in it alone. */

/** Applies `change` to the text between fenced code blocks. */
export function mapOutsideFences(
  markdown: string,
  change: (text: string) => string,
): string {
  const parts: string[] = [];
  let text: string[] = [];
  let fence = "";
  const flush = () => {
    if (text.length) parts.push(change(text.join("\n")));
    text = [];
  };
  for (const line of markdown.split("\n")) {
    const marker = /^\s*(?:>\s*)*(`{3,}|~{3,})/.exec(line)?.[1];
    if (!marker && !fence) {
      text.push(line);
      continue;
    }
    flush();
    parts.push(line);
    if (!marker) continue;
    if (!fence) fence = marker;
    else if (marker.startsWith(fence)) fence = "";
  }
  flush();
  return parts.join("\n");
}

/** Applies `change` to the text around inline code spans. */
export function mapOutsideInlineCode(
  text: string,
  change: (text: string) => string,
): string {
  const code = /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g;
  let result = "";
  let at = 0;
  for (const match of text.matchAll(code)) {
    result += change(text.slice(at, match.index)) + match[0];
    at = match.index + match[0].length;
  }
  return result + change(text.slice(at));
}
