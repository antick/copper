import {
  headingResolver,
  markdownHeadings,
} from "@/features/editor/heading-resolver";
import { noteParagraphs } from "../../../shared/note-blocks";

/** Splits `Note#Heading` or `Note#^id` into its note and part. */
export function embedTarget(target: string) {
  const hash = target.indexOf("#");
  return hash < 0
    ? { note: target.trim(), part: "" }
    : {
        note: target.slice(0, hash).trim(),
        part: target.slice(hash + 1).trim(),
      };
}

/** A section, a paragraph or the whole text. Null when the part is missing. */
export function notePart(body: string, part: string): string | null {
  if (!part) return body;
  const source = body.replace(/\r\n?/g, "\n");
  const lines = source.split("\n");
  if (part.startsWith("^")) {
    const found = noteParagraphs(source).find(({ id }) => id === part.slice(1));
    if (!found) return null;
    const own = lines.slice(found.from, found.to + 1);
    const indent = /^\s*/.exec(own[0])?.[0].length ?? 0;
    return own
      .map((line) => line.slice(Math.min(indent, line.search(/\S|$/))))
      .join("\n");
  }
  const headings = markdownHeadings(source);
  const start = headingResolver(headings)(part);
  if (!start) return null;
  const end = headings.find(
    ({ line, level, column }) =>
      !column && line > start.line && level <= start.level,
  );
  return lines.slice(start.line, end?.line).join("\n");
}

/** How deep notes inside notes are shown. */
export const EMBED_DEPTH = 3;
