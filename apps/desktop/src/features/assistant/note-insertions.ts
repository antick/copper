import {
  type AssistantSource,
  SUMMARY_TEMPLATES,
  type SummaryTemplate,
} from "../../../shared/assistant";
import { mapOutsideFences } from "../../../shared/markdown-code";
import { linkTarget, relativePath } from "../../../shared/vault-links";

/** Markdown the assistant adds to notes, and the text it reads from them. */

export function withoutFrontmatter(markdown: string): string {
  return markdown.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
}

/** Links to each source from a note, leaving out links to the note itself. */
export function sourceLinks(
  sources: readonly AssistantSource[],
  notePath: string,
): (string | null)[] {
  return sources.map((source) => {
    if (!source.path || source.path === notePath) return null;
    const target = linkTarget(relativePath(notePath, source.path));
    return source.page
      ? `[p. ${source.page}](${target}#page=${source.page})`
      : `[${source.title.replace(/[[\]]/g, "")}](${target})`;
  });
}

export function appendBlock(markdown: string, block: string): string {
  const body = markdown.trimEnd();
  return `${body}${body ? "\n\n" : ""}${block.trim()}\n`;
}

export function summaryBlock(
  template: SummaryTemplate,
  text: string,
  model: string,
): string {
  const label = SUMMARY_TEMPLATES.find((item) => item.id === template)?.label;
  // Keep the answer's own headings below the summary's heading.
  const body = mapOutsideFences(text, (part) =>
    part.replace(/^(#{1,2})\s/gm, "### "),
  );
  return `## Summary: ${label}\n\n*Written by AI (${model}).*\n\n${body}`;
}

export function explanationBlock(
  quote: string,
  text: string,
  model: string,
  source: string | null,
): string {
  const quoted = quote
    .trim()
    .split(/\r?\n/)
    .map((line) => `> ${line}`.trimEnd())
    .join("\n");
  return `${quoted}\n\n${source ? `From ${source}. ` : ""}*Explained by AI (${model}):*\n\n${text}`;
}

interface CodeState {
  fence: string;
}

function inFence(state: CodeState, line: string): boolean {
  const marker = /^\s*(?:>\s*)*(`{3,}|~{3,})/.exec(line)?.[1];
  if (!marker) return state.fence !== "";
  if (!state.fence) state.fence = marker;
  else if (marker[0] === state.fence[0] && marker.length >= state.fence.length)
    state.fence = "";
  return true;
}

const URL_PATTERN = /https?:\/\/[^\s<>"'`|\\\]]+/g;

function urlsIn(line: string): string[] {
  return (line.replace(/`[^`]*`/g, "").match(URL_PATTERN) ?? [])
    .map((raw) => {
      let url = raw.replace(/[.,;:!?*_]+$/, "");
      // Drop a closing bracket that belongs to the Markdown link around it.
      while (url.endsWith(")") && url.split(")").length > url.split("(").length)
        url = url.slice(0, -1).replace(/[.,;:!?*_]+$/, "");
      return url;
    })
    .filter((url) => URL.canParse(url));
}

/** Web links in a note, in order and without duplicates or code. */
export function webLinks(markdown: string): string[] {
  const state: CodeState = { fence: "" };
  const links = withoutFrontmatter(markdown)
    .split("\n")
    .flatMap((line) => (inFence(state, line) ? [] : urlsIn(line)));
  return [...new Set(links)];
}

/**
 * Adds a link summary below the paragraph, list item or table that contains
 * the link. Returns null when the link is no longer in the note.
 */
export function insertBelowLink(
  markdown: string,
  url: string,
  title: string,
  summary: string,
): string | null {
  const offset = markdown.length - withoutFrontmatter(markdown).length;
  const lines = markdown.slice(offset).split("\n");
  const state: CodeState = { fence: "" };
  const at = lines.findIndex(
    (line) => !inFence(state, line) && urlsIn(line).includes(url),
  );
  if (at < 0) return null;
  const item = /^(\s*)([-*+]|\d+[.)])\s+/.exec(lines[at] ?? "");
  let end = at;
  while (end + 1 < lines.length) {
    const next = lines[end + 1] ?? "";
    if (!next.trim() || /^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s)/.test(next)) break;
    end += 1;
  }
  const indent = item ? " ".repeat(item[0].length) : "";
  const text = `**${title.replace(/\s+/g, " ").trim() || url}**: ${summary.replace(/\s+/g, " ").trim()} *(AI summary of <${url}>)*`;
  const before = lines.slice(0, end + 1);
  const after = lines.slice(end + 1);
  return (
    markdown.slice(0, offset) +
    [
      ...before,
      "",
      `${indent}> ${text}`,
      ...(after[0]?.trim() ? [""] : []),
      ...after,
    ].join("\n")
  );
}

/** Adds tags as a last line, matching how Journal stores them. */
export function withTag(body: string, tag: string): string {
  const text = body.trimEnd();
  const lastLine = text.slice(text.lastIndexOf("\n") + 1);
  return /^(#[^\s#]+\s*)+$/.test(lastLine)
    ? `${text} #${tag}`
    : `${text}\n\n#${tag}`;
}
