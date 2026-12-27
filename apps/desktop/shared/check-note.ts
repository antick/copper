/** Finds mistakes in the Markdown of a note. */
import { wikiLinkParts } from "./note-links";
import { tableAlignments, tableCells } from "./table-edit";
import { bareDestination, LINK_DESTINATION, linkedPath } from "./vault-links";

export interface NoteProblem {
  /** Place of the mistake in the text. */
  from: number;
  to: number;
  message: string;
  /** Text that corrects it. */
  fix?: string;
  /** What to look up in the Vault before it counts as a mistake. */
  target?: { kind: "wiki" | "path"; name: string; heading: string };
}

interface Line {
  text: string;
  from: number;
  /** Inside a code block, a formula or the properties. */
  literal: boolean;
}

function readLines(source: string): { lines: Line[]; problems: NoteProblem[] } {
  const problems: NoteProblem[] = [];
  const lines: Line[] = [];
  let from = 0;
  let fence: { sign: string; size: number; from: number } | undefined;
  let math: number | undefined;
  const texts = source.split("\n");
  let properties = texts[0]?.trim() === "---";
  if (
    properties &&
    !texts.slice(1).some((text) => /^(?:---|\.\.\.)\s*$/.test(text))
  )
    properties = false;
  for (const [index, text] of texts.entries()) {
    const start = from;
    from += text.length + 1;
    let literal = true;
    const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
    if (properties) {
      if (index && /^(?:---|\.\.\.)\s*$/.test(text)) properties = false;
    } else if (fence) {
      if (
        mark &&
        mark[1][0] === fence.sign &&
        mark[1].length >= fence.size &&
        !mark[2].trim()
      )
        fence = undefined;
    } else if (math !== undefined) {
      if (text.trimEnd().endsWith("$$")) math = undefined;
    } else if (mark && !(mark[1][0] === "`" && mark[2].includes("`")))
      fence = { sign: mark[1][0], size: mark[1].length, from: start };
    else if (/^ {0,3}\$\$/.test(text) && !text.trim().slice(2).includes("$$"))
      math = start;
    else literal = false;
    lines.push({ text, from: start, literal });
  }
  const end = source.length;
  const open = (at: number, what: string) =>
    problems.push({
      from: at,
      to: source.indexOf("\n", at) < 0 ? end : source.indexOf("\n", at),
      message: `This ${what} has no end, so all text below belongs to it.`,
    });
  if (fence) open(fence.from, "code block");
  if (math !== undefined) open(math, "formula");
  return { lines, problems };
}

/** Code in a line, as spaces, so that places stay the same. */
const withoutCode = (text: string) =>
  text.replace(/(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g, (all) =>
    " ".repeat(all.length),
  );

/**
 * Marks such as `** bold **`. Marks that format text are taken in pairs first,
 * so the space between two of them is not mistaken for one inside.
 */
function spacedMarks(text: string) {
  const found: { from: number; to: number; mark: string }[] = [];
  for (const mark of ["**", "~~", "=="]) {
    const sign = mark[0] === "*" ? "\\*" : mark[0];
    const places = [
      ...text.matchAll(new RegExp(`(?<!${sign})${sign}{2}(?!${sign})`, "g")),
    ].map(({ index }) => index);
    const opens = (at: number) => /\S/.test(text[at + 2] ?? "");
    const closes = (at: number) => /\S/.test(text[at - 1] ?? "");
    for (let index = 0; index < places.length - 1; index += 1) {
      const from = places[index];
      if (opens(from)) {
        const end = places.findIndex(
          (at, other) => other > index && closes(at),
        );
        if (end > 0) index = end;
        continue;
      }
      const to = places[index + 1];
      const inner = text.slice(from + 2, to);
      if (
        !/^\s+[^*~=]*[^*~=\s]\s+$/.test(inner) ||
        // The second mark starts formatted text of its own.
        /[\p{L}\p{N}]/u.test(text[to + 2] ?? "")
      )
        continue;
      found.push({ from, to: to + 2, mark });
      index += 1;
    }
  }
  return found;
}

export function checkNote(source: string): NoteProblem[] {
  const { lines, problems } = readLines(source);
  const add = (
    line: Line,
    at: number,
    length: number,
    message: string,
    fix?: string,
  ) =>
    problems.push({
      from: line.from + at,
      to: line.from + at + length,
      message,
      ...(fix === undefined ? {} : { fix }),
    });
  let level = 0;
  const footnotes = new Map<string, NoteProblem>();
  const notes = new Map<string, NoteProblem>();
  const headings = new Map<string, number>();
  let table: number | undefined;
  for (const [index, line] of lines.entries()) {
    if (line.literal) {
      table = undefined;
      continue;
    }
    const text = withoutCode(line.text);
    /** A part of the line with its code. */
    const written = (from: number, length: number) =>
      line.text.slice(from, from + length);

    const heading = /^ {0,3}(#{1,6})(\s+)(.*)$/.exec(line.text);
    if (heading) {
      const depth = heading[1].length;
      const words = heading[3].replace(/(?:^|\s+)#+\s*$/, "").trim();
      if (!words) add(line, 0, text.length, "This heading has no text.");
      if (level && depth > level + 1)
        add(
          line,
          text.indexOf("#"),
          depth,
          `This heading jumps from level ${level} to ${depth}.`,
          "#".repeat(level + 1),
        );
      level = level && depth > level + 1 ? level + 1 : depth;
      const name = `${depth} ${words.toLowerCase()}`;
      if (words && headings.has(name))
        add(
          line,
          0,
          text.length,
          "Another heading has the same text, so a link reaches only the first one.",
        );
      headings.set(name, index);
    }

    // The whole line, because spaces in place of code would look like a to-do.
    const box =
      /^(\s*[-*+])(\[[ xX]?\]\s?|\s+\[\]\s?|\s+\[[ xX]\](?=\S)(?!\())/.exec(
        line.text,
      );
    if (box)
      add(
        line,
        box[1].length,
        box[2].length,
        "This is not a to-do yet, because a space is missing.",
        ` [${/x/i.test(box[2]) ? "x" : " "}] `,
      );

    for (const match of text.matchAll(
      /(?<![\]\w])\(([^()\n]+)\)\[([^[\]\n]+)\]/g,
    ))
      if (/^https?:|\.\w+$/i.test(match[2]))
        add(
          line,
          match.index,
          match[0].length,
          "The brackets of this link are the wrong way round.",
          `[${written(match.index + 1, match[1].length)}](${match[2]})`,
        );
    for (const { from, to, mark } of spacedMarks(text))
      add(
        line,
        from,
        to - from,
        "Marks with spaces inside do not format the text.",
        `${mark}${line.text.slice(from + mark.length, to - mark.length).trim()}${mark}`,
      );
    const links = new RegExp(
      String.raw`(!?)\[([^\]]*)\]\((${LINK_DESTINATION})?(?:\s+"[^"]*")?\)`,
      "g",
    );
    for (const match of text.matchAll(links)) {
      const address = match[3] ? bareDestination(match[3]).trim() : "";
      const place = [match.index, match[0].length] as const;
      if (!address) add(line, ...place, "This link has no address.");
      else if (!match[1] && !written(match.index + 1, match[2].length).trim())
        add(
          line,
          ...place,
          "This link has no text to click.",
          `[${address}](${match[3]})`,
        );
      else if (!/^(?:[a-z][a-z\d+.-]*:|#|\/)/i.test(address)) {
        const [path = "", heading = ""] = address.split("#");
        const name = linkedPath(path);
        problems.push({
          from: line.from + match.index,
          to: line.from + match.index + match[0].length,
          message: `“${name}” is not in this Vault.`,
          target: { kind: "path", name, heading },
        });
      }
    }
    for (const match of text.matchAll(/!?\[\[([^[\]\n]*)\]\]/g)) {
      const { note, heading } = wikiLinkParts(match[1]);
      if (!note && !heading) {
        add(line, match.index, match[0].length, "This link names no note.");
        continue;
      }
      problems.push({
        from: line.from + match.index,
        to: line.from + match.index + match[0].length,
        message: note
          ? `“${note}” is not in this Vault.`
          : `There is no heading “${heading.slice(1)}” in this note.`,
        target: { kind: "wiki", name: note, heading: heading.slice(1) },
      });
    }

    const own = /^\[\^([^\]\s]+)\]:/.exec(text);
    if (own)
      notes.set(own[1], {
        from: line.from,
        to: line.from + own[0].length,
        message: `Nothing in the text leads to footnote ${own[1]}.`,
      });
    for (const match of text
      .slice(own?.[0].length ?? 0)
      .matchAll(/\[\^([^\]\s]+)\]/g)) {
      const from = line.from + (own?.[0].length ?? 0) + match.index;
      if (!footnotes.has(match[1]))
        footnotes.set(match[1], {
          from,
          to: from + match[0].length,
          message: `Footnote ${match[1]} has no text.`,
        });
    }

    const next = lines[index + 1];
    const columns =
      text.includes("|") && next && !next.literal
        ? tableAlignments(next.text)?.length
        : undefined;
    if (table === undefined && columns !== undefined) {
      table = tableCells(line.text).length;
      if (table !== columns)
        add(
          line,
          0,
          text.length,
          `The table has ${table} titles and ${columns} columns, so it is not drawn.`,
        );
    } else if (table !== undefined) {
      if (!text.trim() || !text.includes("|")) table = undefined;
      else if (tableCells(line.text).length > table)
        add(
          line,
          0,
          text.length,
          `This row has more cells than the table has columns (${table}).`,
        );
    }
  }
  for (const [label, problem] of footnotes)
    if (!notes.has(label)) problems.push(problem);
  for (const [label, problem] of notes)
    if (!footnotes.has(label)) problems.push(problem);
  return problems.sort((a, b) => a.from - b.from);
}

/** Corrects everything that has one clear correction. */
export function fixNote(
  source: string,
  problems: readonly NoteProblem[],
): string {
  let end = source.length;
  let text = source;
  for (const { from, to, fix } of [...problems].reverse()) {
    if (fix === undefined || to > end) continue;
    text = text.slice(0, from) + fix + text.slice(to);
    end = from;
  }
  return text;
}
