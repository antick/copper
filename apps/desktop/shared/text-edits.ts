import { lineChanges } from "./line-diff";

/** One change between two texts, at a place in the first one. */
export interface TextEdit {
  from: number;
  to: number;
  /** What stands there now. */
  before: string;
  insert: string;
}

/**
 * An answer with the spaces and line breaks around the text it is about. Models
 * leave them out, and that is no change.
 */
export function withEdgesOf(before: string, answer: string): string {
  const [start = ""] = /^\s*/.exec(before) ?? [];
  const [end = ""] = /\s*$/.exec(before.slice(start.length)) ?? [];
  return start + answer.trim() + end;
}

/** The changes from one text to another, each with its own whole lines. */
export function textEdits(before: string, after: string): TextEdit[] {
  const edits: TextEdit[] = [];
  let at = 0;
  let open:
    | { from: number; after: boolean; del: string[]; add: string[] }
    | undefined;
  const close = () => {
    if (!open) return;
    const { from, after: atEnd, del, add } = open;
    const old = del.join("\n");
    // A change takes its line breaks with it, except at the end of the text.
    const to = del.length
      ? Math.min(before.length, from + old.length + 1)
      : from;
    const ends = del.length > 0 && from + old.length >= before.length;
    const text = add.join("\n");
    edits.push({
      from: ends && !add.length && from > 0 ? from - 1 : from,
      to,
      before: old,
      insert: add.length
        ? del.length
          ? text + (ends ? "" : "\n")
          : atEnd
            ? `\n${text}`
            : `${text}\n`
        : "",
    });
    open = undefined;
  };
  for (const { kind, text } of lineChanges(before, after)) {
    if (kind === "same") {
      close();
      at += text.length + 1;
      continue;
    }
    open ??= {
      from: Math.min(at, before.length),
      // Past the last line, which has no line break of its own.
      after: at > before.length,
      del: [],
      add: [],
    };
    if (kind === "del") {
      open.del.push(text);
      at += text.length + 1;
    } else open.add.push(text);
  }
  close();
  return edits;
}
