/** Finds the name of a note in other notes where it is not a link yet. */

import { mapOutsideFences } from "./markdown-code";

/**
 * Headings, inline code, text that already leads somewhere and text that a
 * link would break. A heading comes first, so code in it does not split it.
 */
const TAKEN =
  /^ {0,3}#{1,6}\s.*$|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)|!?\[\[[^\]\n]*\]\]|!?\[[^\]\n]*\](?:\([^)\n]*\)|\[[^\]\n]*\])|^ {0,3}\[[^\]\n]+\]:.*$|<[^>\n]*>|[a-z][a-z\d+.-]*:\/\/\S+|\[[a-z][\w -]*::[^\]\n]*\]/gim;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function mentionPattern(names: readonly string[]): RegExp | null {
  const words = [...new Set(names.map((name) => name.trim()))]
    // Short names and numbers would match nearly every note.
    .filter((name) => name.length >= 3 && /\p{L}/u.test(name))
    .sort((a, b) => b.length - a.length)
    .map((name) => escaped(name).replace(/\s+/g, "[ \\t]+"));
  return words.length
    ? new RegExp(
        `(?<![\\p{L}\\p{N}_#/\\-])(?:${words.join("|")})(?![\\p{L}\\p{N}_/\\-])`,
        "giu",
      )
    : null;
}

/** Replaces each mention in the body. The properties are left alone. */
export function replaceMentions(
  source: string,
  names: readonly string[],
  /** Gets the whole line of the mention, and its column there. */
  replace: (written: string, line: string, column: number) => string,
): string {
  const pattern = mentionPattern(names);
  if (!pattern) return source;
  const end = source.startsWith("---") ? source.indexOf("\n---", 3) : -1;
  const lineEnd = end < 0 ? -1 : source.indexOf("\n", end + 1);
  const start = end < 0 ? 0 : lineEnd < 0 ? source.length : lineEnd + 1;
  return (
    source.slice(0, start) +
    mapOutsideFences(source.slice(start), (text) => {
      const change = (from: number, to?: number) =>
        text.slice(from, to).replace(pattern, (written, offset: number) => {
          const at = from + offset;
          const line = text.lastIndexOf("\n", at) + 1;
          const end = text.indexOf("\n", at);
          return replace(
            written,
            text.slice(line, end < 0 ? undefined : end),
            at - line,
          );
        });
      let result = "";
      let at = 0;
      for (const match of text.matchAll(TAKEN)) {
        result += change(at, match.index) + match[0];
        at = match.index + match[0].length;
      }
      return result + change(at);
    })
  );
}

export interface MentionSnippet {
  before: string;
  match: string;
  after: string;
}

const AROUND = 48;

/** The words around the first mention, or null without one. */
export function readMentions(
  source: string,
  names: readonly string[],
): MentionSnippet | null {
  let snippet: MentionSnippet | null = null;
  replaceMentions(source, names, (written, line, at) => {
    if (!snippet) {
      const before = line.slice(0, at);
      const after = line.slice(at + written.length);
      snippet = {
        before:
          before.length > AROUND
            ? `…${before.slice(-AROUND)}`
            : before.replace(/^\s*(?:[-*+>]\s+)*(?:\[[ xX]\]\s+)?/, ""),
        match: written,
        after:
          after.length > AROUND
            ? `${after.slice(0, AROUND)}…`
            : after.trimEnd(),
      };
    }
    return written;
  });
  return snippet;
}
