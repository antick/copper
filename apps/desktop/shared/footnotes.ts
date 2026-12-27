/** Keeps footnotes with their text when parts of notes move. */
import { mapOutsideInlineCode } from "./markdown-code";
import { maskLinkCode } from "./note-links";

const MARK = /\[\^([^\]\s]+)\]/g;
const DEFINITION = /^ {0,3}\[\^([^\]\s]+)\]:/;
/** A line of these kinds ends a paragraph, also without a blank line. */
const NEW_BLOCK =
  /^ {0,3}(?:#{1,6}(?:\s|$)|[-*+]\s|\d{1,9}[.)]\s|>|`{3}|~{3}|\||(?:[-*_] *){3,}$)/;
const INDENTED = /^(?: {4}| {0,3}\t)\s*\S/;

interface Definition {
  label: string;
  from: number;
  /** After its last line break. */
  to: number;
  text: string;
  /** Labels of the footnotes that it names itself. */
  uses: string[];
}
interface Footnotes {
  definitions: Definition[];
  /** Labels in the text outside the definitions. */
  uses: Set<string>;
  /** The text at the same places, with its code as spaces. */
  masked: string;
}

const labelsIn = (masked: string) =>
  [...masked.matchAll(MARK)].map(([, label = ""]) => label);
const spaces = (text: string) => text.replace(/[^\n]/g, " ");

function readFootnotes(source: string): Footnotes {
  if (!source.includes("[^"))
    return { definitions: [], uses: new Set(), masked: source };
  const lines = source.split("\n");
  const outside = maskLinkCode(source).split("\n");
  const definitions: Definition[] = [];
  const uses = new Set<string>();
  const masked: string[] = [];
  let from = 0;
  for (let at = 0; at < lines.length; ) {
    const label = DEFINITION.exec(outside[at] ?? "")?.[1];
    if (!label) {
      for (const used of labelsIn(outside[at] ?? "")) uses.add(used);
      masked.push(outside[at] ?? "");
      from += (lines[at] ?? "").length + 1;
      at += 1;
      continue;
    }
    let end = at + 1;
    for (let next = end; next < lines.length; next += 1) {
      const line = lines[next] ?? "";
      if (!line.trim()) continue;
      const goesOn =
        INDENTED.test(line) ||
        (next === end && !NEW_BLOCK.test(line) && !DEFINITION.test(line));
      if (!goesOn) break;
      end = next + 1;
    }
    const text = lines.slice(at, end).join("\n");
    // Its indented lines are text here, and code anywhere else.
    const own = mapOutsideInlineCode(text, (part) => part, spaces);
    masked.push(own);
    const to = Math.min(source.length, from + text.length + 1);
    definitions.push({
      label,
      from,
      to,
      text,
      uses: labelsIn(own.replace(DEFINITION, "")),
    });
    from += text.length + 1;
    at = end;
  }
  return { definitions, uses, masked: masked.join("\n") };
}

/** The footnotes that a text needs, also those that other footnotes name. */
function needed(
  { uses }: Footnotes,
  known: ReadonlyMap<string, Definition>,
): Set<string> {
  const found = new Set<string>();
  const waiting = [...uses];
  for (let label = waiting.pop(); label; label = waiting.pop()) {
    if (found.has(label)) continue;
    found.add(label);
    waiting.push(...(known.get(label)?.uses ?? []));
  }
  return found;
}

const byLabel = (definitions: readonly Definition[]) =>
  new Map(definitions.map((definition) => [definition.label, definition]));

/**
 * What a part of a note needs to stand alone: the footnotes to take out,
 * because only the rest of the note uses them, and the ones to add at the end.
 */
export function footnoteChanges(
  part: string,
  whole: string,
): { drop: { from: number; to: number }[]; add: string } {
  const own = readFootnotes(part);
  const all = readFootnotes(whole);
  const known = byLabel(all.definitions);
  const wanted = needed(own, known);
  const used = needed(all, known);
  const here = byLabel(own.definitions);
  return {
    drop: own.definitions
      .filter(
        ({ label, text }) =>
          !wanted.has(label) &&
          used.has(label) &&
          // Of several texts with one label, only the last one goes along.
          known.get(label)?.text === text,
      )
      .map(({ from, to }) => ({ from, to })),
    add: [...known.values()]
      .filter(({ label }) => wanted.has(label) && !here.has(label))
      .map(({ text }) => text)
      .join("\n"),
  };
}

/** A part of a note with exactly the footnotes that belong to it. */
export function withOwnFootnotes(part: string, whole: string): string {
  const { drop, add } = footnoteChanges(part, whole);
  if (!drop.length && !add) return part;
  let text = part;
  for (const { from, to } of [...drop].reverse())
    text = text.slice(0, from) + text.slice(to);
  text = text.trimEnd();
  return `${text}${text && add ? "\n\n" : ""}${add}\n`;
}

/** Gives footnotes other names where another note has the same ones. */
export function withFreeFootnotes(text: string, other: string): string {
  const own = readFootnotes(text);
  const there = readFootnotes(other);
  const defined = new Set(
    [...own.definitions, ...there.definitions].map(({ label }) => label),
  );
  const theirs = new Set(labelsIn(there.masked));
  const mine = new Set(labelsIn(own.masked));
  const taken = new Set([...theirs, ...mine]);
  const names = new Map<string, string>();
  for (const label of mine) {
    // Without a text in either note, it is no footnote.
    if (!theirs.has(label) || !defined.has(label)) continue;
    const number = /^\d+$/.test(label);
    let count = number ? 1 : 2;
    const name = () => (number ? String(count) : `${label}-${count}`);
    while (taken.has(name())) count += 1;
    taken.add(name());
    names.set(label, name());
  }
  let next = text;
  for (const match of [...own.masked.matchAll(MARK)].reverse()) {
    const name = names.get(match[1] ?? "");
    if (name)
      next = `${next.slice(0, match.index)}[^${name}]${next.slice(match.index + match[0].length)}`;
  }
  return next;
}
