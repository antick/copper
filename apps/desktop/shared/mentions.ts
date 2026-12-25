/** Finds the name of a note in other notes where it is not a link yet. */

import { mapOutsideFences, mapOutsideInlineCode } from "./markdown-code";

/** Text that already leads somewhere, or that a link would break. */
const TAKEN =
  /!?\[\[[^\]\n]*\]\]|!?\[[^\]\n]*\](?:\([^)\n]*\)|\[[^\]\n]*\])|^ {0,3}\[[^\]\n]+\]:.*$|<[^>\n]*>|[a-z][a-z\d+.-]*:\/\/\S+|^ {0,3}#{1,6}\s.*$|\[[a-z][\w -]*::[^\]\n]*\]/gim;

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
  replace: (written: string, line: string) => string,
): string {
  const pattern = mentionPattern(names);
  if (!pattern) return source;
  const end = source.startsWith("---") ? source.indexOf("\n---", 3) : -1;
  const lineEnd = end < 0 ? -1 : source.indexOf("\n", end + 1);
  const start = end < 0 ? 0 : lineEnd < 0 ? source.length : lineEnd + 1;
  const change = (text: string) =>
    text.replace(pattern, (written, at: number, whole: string) => {
      const from = whole.lastIndexOf("\n", at) + 1;
      const to = whole.indexOf("\n", at);
      return replace(written, whole.slice(from, to < 0 ? whole.length : to));
    });
  return (
    source.slice(0, start) +
    mapOutsideFences(source.slice(start), (part) =>
      mapOutsideInlineCode(part, (text) => {
        let result = "";
        let at = 0;
        for (const match of text.matchAll(TAKEN)) {
          result += change(text.slice(at, match.index)) + match[0];
          at = match.index + match[0].length;
        }
        return result + change(text.slice(at));
      }),
    )
  );
}

export interface MentionSnippet {
  before: string;
  match: string;
  after: string;
}

const AROUND = 48;

/** The words around the first mention, and how many there are. */
export function readMentions(
  source: string,
  names: readonly string[],
): { count: number; snippet: MentionSnippet | null } {
  let count = 0;
  let snippet: MentionSnippet | null = null;
  replaceMentions(source, names, (written, line) => {
    count += 1;
    if (!snippet) {
      const at = line.indexOf(written);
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
  return { count, snippet };
}
