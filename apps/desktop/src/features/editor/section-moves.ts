/** Splits, moves and merges parts of notes. Every function returns text. */

import type { EditorState } from "@codemirror/state";
import { headingSection } from "@/features/editor/extensions/block-move";
import {
  headingAt,
  noteHeadings,
} from "@/features/editor/extensions/note-headings";
import { markdownHeadings } from "@/features/editor/heading-resolver";
import type { NoteLinks } from "@/features/editor/note-links";
import { selectedLinesOf } from "@/features/editor/selected-lines";
import { fileStem } from "@/lib/paths";
import { changeLinks } from "../../../shared/note-links";
import { relativePath, resolveVaultPath } from "../../../shared/vault-links";

const PROPERTIES = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;

export const withoutProperties = (text: string) =>
  text.replace(PROPERTIES, "").replace(/^\s*\n/, "");

export interface NotePart {
  from: number;
  to: number;
  /** The heading of the part, when it starts with one. */
  title: string;
  text: string;
}

/** The selected lines, or the section with the cursor. */
export function chosenPart(state: EditorState): NotePart | null {
  const { from, empty } = state.selection.main;
  const { doc } = state;
  if (!empty) {
    const { first, last } = selectedLinesOf(state, state.selection.main);
    const text = doc.sliceString(first.from, last.to);
    return { from: first.from, to: last.to, title: titleOf(text), text };
  }
  const heading = headingAt(noteHeadings(state), doc.lineAt(from).to);
  const section = heading && headingSection(state, heading.from);
  return section
    ? {
        ...section,
        title: heading.label.trim(),
        text: doc.sliceString(section.from, section.to),
      }
    : null;
}

function titleOf(text: string): string {
  const first = markdownHeadings(text)[0];
  return first?.line === text.split("\n").findIndex((line) => line.trim())
    ? first.label.trim()
    : "";
}

/** Moves all headings up or down so that the first one has a level. */
export function withTopLevel(text: string, level: number): string {
  const headings = markdownHeadings(text);
  const top = Math.min(...headings.map((heading) => heading.level));
  if (!headings.length || top === level) return text;
  const lines = text.split("\n");
  for (const { line, level: old } of headings)
    lines[line] = lines[line].replace(
      /^( {0,3})#{1,6}(?=\s)/,
      (_all, indent: string) =>
        `${indent}${"#".repeat(Math.min(6, Math.max(1, old - top + level)))}`,
    );
  return lines.join("\n");
}

/** Keeps the links in text that goes from one note to another. */
export function relocated(text: string, from: string, to: string): string {
  const folder = from.split("/").slice(0, -1).join("/");
  if (folder === to.split("/").slice(0, -1).join("/")) return text;
  return changeLinks(text, {
    wiki: () => null,
    path: (path) => {
      const target = resolveVaultPath(folder, path);
      return target ? relativePath(to, target) : null;
    },
  });
}

/** The heading of a part as it is written, with its formats and links. */
export const writtenTitle = ({ title, text }: SplitPart): string =>
  title
    ? (text.trimStart().split("\n")[0] ?? "")
        .replace(/^#{1,6}\s+/, "")
        .replace(/\s+#+\s*$/, "")
        .trim()
    : "";

/**
 * The body of a new note made from a part, without its own heading. A title
 * that the file name can't hold stays as the first line.
 */
export function partAsNote(
  part: SplitPart,
  from: string,
  to: string,
  title = writtenTitle(part),
): string {
  const body = part.title
    ? part.text.replace(/^\s*[^\n]*\n?(?:[=-]{2,}[ \t]*\n)?/, "")
    : part.text;
  const head = title && title !== fileStem(to) ? `# ${title}\n\n` : "";
  return `${relocated(`${head}${withTopLevel(body.trim(), 2)}`, from, to).trimEnd()}\n`;
}

/** Puts text at the end of a note, or below one of its headings. */
export function withPart(note: string, text: string): string {
  const start = note.trimEnd();
  return `${start}${start ? "\n\n" : ""}${text.trim()}\n`;
}

export interface SplitPart {
  title: string;
  text: string;
}

/**
 * The parts of a note at its widest heading that comes more than once, and
 * the text before them.
 */
export function splitParts(
  source: string,
): { intro: string; parts: SplitPart[] } | null {
  const properties = PROPERTIES.exec(source)?.[0] ?? "";
  const body = source.slice(properties.length);
  const headings = markdownHeadings(body);
  const level = [1, 2, 3, 4, 5, 6].find(
    (depth) => headings.filter((heading) => heading.level === depth).length > 1,
  );
  if (!level) return null;
  const starts = headings.filter((heading) => heading.level === level);
  const lines = body.split("\n");
  return {
    intro: properties + lines.slice(0, starts[0].line).join("\n"),
    parts: starts.map((heading, index) => ({
      title: heading.label.trim(),
      text: lines.slice(heading.line, starts[index + 1]?.line).join("\n"),
    })),
  };
}

/**
 * Points links to one note at another one. `place` is the note with the links.
 * Links that only share the name, but open another note, stay.
 */
export function relinked(
  text: string,
  place: string,
  from: string,
  target: string,
  { find, name }: Pick<NoteLinks, "find" | "name">,
): string {
  const bare = from.replace(/\.md$/i, "");
  const folder = place.split("/").slice(0, -1).join("/");
  const destination = relativePath(place, target);
  return changeLinks(text, {
    wiki: (note) =>
      find(note) === from ? (name(target) ?? { destination }) : null,
    // The extension can be missing from a link too.
    path: (path) =>
      [from, bare].includes(resolveVaultPath(folder, path) ?? "")
        ? destination
        : null,
  });
}
