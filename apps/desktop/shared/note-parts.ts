/** A long document as a list of links to its notes. Moving a line plans it. */

import { bodyStart, fenceTracker } from "./markdown-code";
import { wikiLinkParts } from "./note-links";
import { bareDestination, LINK_DESTINATION, linkedPath } from "./vault-links";

/** The property that turns a note with a list of links into a long document. */
export const COMBINED = "combined";

export interface NotePart {
  /** Counted from 0. */
  line: number;
  /** The line after its last child. */
  end: number;
  depth: number;
  indent: number;
  /** Words of the line, or the name that a link shows. */
  label: string;
  /** What the link means, or null for a part that is only planned. */
  target: string | null;
  /** The target is a path from the folder of this note, not a name. */
  relative?: true;
}

const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)(?:\[[ xX]\][ \t]+)?(.*)$/;
const LINK = /^\[\[([^[\]\n]+)\]\]/;
/** A Markdown link, for names that a wiki link can't hold. */
const PATH_LINK = new RegExp(
  String.raw`^\[((?:\\.|[^\\[\]]|\[[^[\]]*\])+)\]\((${LINK_DESTINATION})(?:\s+"[^"]*")?\)`,
);
const widthOf = (space: string) => space.replace(/\t/g, "    ").length;
const contentIndent = (line: string) => {
  const match = ITEM.exec(line);
  return match
    ? widthOf(`${match[1]}${" ".repeat(match[2]?.length ?? 1)}${match[3]}`)
    : 0;
};

/** The name and the note of a Markdown link. Nothing for other addresses. */
function pathLink(text: string) {
  const [, label = "", raw = ""] = PATH_LINK.exec(text) ?? [];
  const address = bareDestination(raw);
  if (!address || /^([a-z][a-z\d+.-]*:|[#/])/i.test(address)) return undefined;
  const note = linkedPath(address.replace(/[?#].*$/, ""));
  return /\.(md|markdown)$/i.test(note)
    ? { note, label: label.replace(/\\([[\]\\])/g, "$1") }
    : undefined;
}

export function noteParts(contents: string): NotePart[] {
  const lines = contents.split("\n");
  const inFence = fenceTracker();
  const parts: NotePart[] = [];
  const above: NotePart[] = [];
  const first = bodyStart(lines);
  for (const [at, raw] of lines.entries()) {
    if (at < first || inFence(raw)) continue;
    const line = raw.replace(/\r$/, "");
    const indent = widthOf(/^[ \t]*/.exec(line)?.[0] ?? "");
    if (line.trim())
      while (above.length && (above.at(-1)?.indent ?? 0) >= indent) above.pop();
    const match = ITEM.exec(line);
    if (!match) {
      for (const part of above) if (line.trim()) part.end = at + 1;
      continue;
    }
    const text = (match[4] ?? "").trim();
    const link = LINK.exec(text)?.[1];
    const path = pathLink(text);
    const { note, label } = link
      ? wikiLinkParts(link)
      : (path ?? { note: null, label: undefined });
    const part: NotePart = {
      line: at,
      end: at + 1,
      depth: above.length,
      indent,
      label:
        label?.trim() || note?.split("/").at(-1)?.replace(/\.md$/i, "") || text,
      target: note || null,
      ...(path ? { relative: true } : {}),
    };
    for (const parent of above) parent.end = at + 1;
    above.push(part);
    parts.push(part);
  }
  return parts;
}

const shift = (lines: readonly string[], by: number) =>
  lines.map((line) => {
    if (!line.trim()) return line;
    const space = /^[ \t]*/.exec(line)?.[0] ?? "";
    return `${" ".repeat(Math.max(0, widthOf(space) + by))}${line.slice(space.length)}`;
  });

/** Puts a part with its children before or after another one. */
export function movePart(
  contents: string,
  from: number,
  to: number,
  place: "before" | "after",
): string {
  const parts = noteParts(contents);
  const part = parts[from];
  const target = parts[to];
  if (!part || !target) return contents;
  if (target.line >= part.line && target.line < part.end) return contents;
  const lines = contents.split("\n");
  const own = shift(
    lines.slice(part.line, part.end),
    target.indent - part.indent,
  );
  const at = place === "before" ? target.line : target.end;
  const next = [...lines.slice(0, at), ...own, ...lines.slice(at)];
  next.splice(
    part.line + (at <= part.line ? own.length : 0),
    part.end - part.line,
  );
  return next.join("\n");
}

/** The part beside this one that has the same parent. */
export function siblingOf(parts: readonly NotePart[], at: number, by: -1 | 1) {
  const part = parts[at];
  if (!part) return -1;
  for (
    let index = at + by;
    parts[index] && (parts[index]?.depth ?? 0) >= part.depth;
    index += by
  )
    if (parts[index]?.depth === part.depth) return index;
  return -1;
}

/** Makes a part a child of the one before it, or a sibling of its parent. */
export function indentPart(contents: string, at: number, by: -1 | 1): string {
  const parts = noteParts(contents);
  const part = parts[at];
  if (!part) return contents;
  const lines = contents.split("\n");
  if (by === 1) {
    const before = parts[siblingOf(parts, at, -1)];
    if (!before) return contents;
    const indent = contentIndent(lines[before.line] ?? "");
    lines.splice(
      part.line,
      part.end - part.line,
      ...shift(lines.slice(part.line, part.end), indent - part.indent),
    );
    return lines.join("\n");
  }
  const parent = parts
    .slice(0, at)
    .filter((other) => other.depth === part.depth - 1)
    .at(-1);
  if (!parent) return contents;
  // After its parent, so that the parts below don't become its children.
  return movePart(contents, at, parts.indexOf(parent), "after");
}

/** Takes one line out of the list. Its children move up. */
export function removePart(contents: string, at: number): string {
  const parts = noteParts(contents);
  const part = parts[at];
  if (!part) return contents;
  const lines = contents.split("\n");
  const child = parts[at + 1];
  const by = child && child.depth > part.depth ? part.indent - child.indent : 0;
  lines.splice(
    part.line,
    part.end - part.line,
    ...shift(lines.slice(part.line + 1, part.end), by),
  );
  return lines.join("\n");
}

/** Changes the words of a part, such as a plan that becomes a link. */
export function renamePart(contents: string, at: number, text: string): string {
  const part = noteParts(contents)[at];
  if (!part) return contents;
  const lines = contents.split("\n");
  const line = lines[part.line] ?? "";
  const end = line.endsWith("\r") ? "\r" : "";
  lines[part.line] =
    line
      .slice(0, line.length - end.length)
      .replace(ITEM, (_, space: string, mark: string, gap: string) =>
        [space, mark, gap, text].join(""),
      ) + end;
  return lines.join("\n");
}

/** Changes only the link at the start of a part. */
export function relinkPart(contents: string, at: number, link: string): string {
  const part = noteParts(contents)[at];
  if (!part?.target) return contents;
  const lines = contents.split("\n");
  const line = lines[part.line] ?? "";
  const text = ITEM.exec(line.replace(/\r$/, ""))?.[4] ?? "";
  const start = line.lastIndexOf(text);
  lines[part.line] =
    line.slice(0, start) +
    line.slice(start).replace(part.relative ? PATH_LINK : LINK, () => link);
  return lines.join("\n");
}

export function addPart(contents: string, text: string): string {
  const parts = noteParts(contents);
  const lines = contents.split("\n");
  const last = parts.filter(({ depth }) => depth === 0).at(-1);
  if (!last) return `${contents.trimEnd()}\n\n- ${text}\n`;
  const mark = ITEM.exec(lines[last.line] ?? "");
  const number = /^\d/.test(mark?.[2] ?? "")
    ? `${Number.parseInt(mark?.[2] ?? "0", 10) + 1}${mark?.[2]?.at(-1)}`
    : (mark?.[2] ?? "-");
  lines.splice(last.end, 0, `${mark?.[1] ?? ""}${number} ${text}`);
  return lines.join("\n");
}
