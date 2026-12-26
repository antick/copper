/** Changes the links in a note while leaving its code alone. */

import MarkdownIt from "markdown-it";
import { mapOutsideFences, mapOutsideInlineCode } from "./markdown-code";
import { bareDestination, LINK_TARGET, linkTarget } from "./vault-links";

const WIKI_LINK = /\[\[([^[\]\n]+)\]\]/g;

export interface WikiLinkParts {
  note: string;
  /** Starts with `#`, or empty. */
  heading: string;
  /** Text after `|`, or undefined. */
  label?: string;
}

/** Splits `Note#Heading|label`. Tables escape the bar as `\|`. */
export function wikiLinkParts(inner: string): WikiLinkParts {
  const bar = inner.indexOf("|");
  const target = bar < 0 ? inner : inner.slice(0, bar).replace(/\\$/, "");
  const hash = target.indexOf("#");
  return {
    note: (hash < 0 ? target : target.slice(0, hash)).trim(),
    heading: hash < 0 ? "" : target.slice(hash).trim(),
    ...(bar < 0 ? {} : { label: inner.slice(bar + 1) }),
  };
}

/** Whether a name can stand in a wiki link without ending it early. */
export function fitsWikiLink(name: string): boolean {
  return !/[[\]|#\n]/.test(name);
}

export interface LinkChanges {
  /**
   * New target for a wiki link to a note, null to leave the link alone, or a
   * Vault link destination when the name does not fit in a wiki link.
   */
  wiki: (note: string) => string | { destination: string } | null;
  /** New destination for a decoded relative path, or null to leave it. */
  path: (path: string) => string | null;
}

function changeWiki(text: string, change: LinkChanges["wiki"]): string {
  return text.replace(WIKI_LINK, (whole, inner: string, at: number) => {
    const { note, heading, label } = wikiLinkParts(inner);
    if (!note) return whole;
    const next = change(note);
    if (next === null) return whole;
    if (typeof next === "string") {
      const start = inner.indexOf(note);
      return `[[${inner.slice(0, start)}${next}${inner.slice(start + note.length)}]]`;
    }
    // An embed has no Markdown form that keeps its meaning.
    if (text[at - 1] === "!") return whole;
    return `[${label?.trim() || note}](${linkTarget(next.destination)}${encodeURI(heading)})`;
  });
}

function changePaths(text: string, change: LinkChanges["path"]): string {
  return text.replace(LINK_TARGET, (whole, open: string, raw: string) => {
    const target = bareDestination(raw);
    if (/^([a-z][a-z\d+.-]*:|[#/])/i.test(target)) return whole;
    const cut = target.search(/[?#]/);
    const encoded = cut < 0 ? target : target.slice(0, cut);
    let decoded = encoded;
    try {
      decoded = decodeURIComponent(encoded);
    } catch {
      // A stray percent sign is part of the name.
    }
    const next = change(decoded);
    if (next === null) return whole;
    return `${open}${linkTarget(next)}${cut < 0 ? "" : target.slice(cut)}`;
  });
}

const markdownBlocks = new MarkdownIt().disable("inline");

/** Match backticks within one inline block, retaining the original source and line endings. */
export function mapLinkBlocks(
  source: string,
  change: (text: string) => string,
) {
  return mapOutsideFences(source, (part) => {
    if (!part.includes("`") || !part.includes("\n")) return change(part);
    const lines = part.split("\n");
    const pieces: string[] = [];
    let start = 0;
    function cut(end: number) {
      if (end <= start) return;
      pieces.push(change(lines.slice(start, end).join("\n")));
      start = end;
    }
    for (const token of markdownBlocks.parse(part, {})) {
      if (token.type !== "inline" || !token.map) continue;
      cut(token.map[0]);
      cut(token.map[1]);
    }
    cut(lines.length);
    return pieces.join("\n");
  });
}

export function changeLinks(markdown: string, changes: LinkChanges): string {
  return mapLinkBlocks(markdown, (part) =>
    mapOutsideInlineCode(part, (text) =>
      changePaths(changeWiki(text, changes.wiki), changes.path),
    ),
  );
}

/** Show the first edited passage without sending whole notes to the dialog. */
export function linkExcerpt(before: string, after: string) {
  let offset = 0;
  while (offset < before.length && before[offset] === after[offset]) offset++;
  const excerpt = (value: string) =>
    value.slice(Math.max(0, offset - 48), offset + 90).trim();
  return { before: excerpt(before), after: excerpt(after) };
}
