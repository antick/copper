import type { Text } from "@codemirror/state";
import { type EditorView, hoverTooltip } from "@codemirror/view";
import { inlineMarkdown } from "@/features/editor/extensions/inline-markdown";

const LABEL = /\[\^([^\]\s]+)\]/g;

/**
 * Adds a footnote at the cursor with the next free number and goes to its
 * text at the end of the note. Selected words become that text.
 */
export function insertFootnote(view: EditorView): boolean {
  const { state } = view;
  if (state.readOnly) return false;
  const { doc } = state;
  const text = doc.toString();
  let number = 1;
  for (const [, label] of text.matchAll(LABEL))
    if (/^\d+$/.test(label)) number = Math.max(number, Number(label) + 1);
  const { from, to } = state.selection.main;
  const words = doc.sliceString(from, to).replace(/\s+/g, " ").trim();
  // A footnote sits right after the word it belongs to.
  let start = from;
  if (words) while (start > 0 && /[ \t]/.test(text[start - 1])) start--;
  const mark = `[^${number}]`;
  const rest = text.slice(to).trimEnd();
  const kept = to + rest.length;
  const last = (rest || text.slice(0, start) + mark).split("\n").at(-1) ?? "";
  const gap = /^\[\^[^\]]+\]:/.test(last) ? "\n" : "\n\n";
  const note = `${gap}${mark}: ${words}`;
  view.dispatch({
    changes: [
      { from: start, to, insert: mark + (rest ? "" : note) },
      ...(rest ? [{ from: kept, to: doc.length, insert: `${note}\n` }] : []),
    ],
    userEvent: "input.complete",
  });
  const end = rest
    ? view.state.doc.length - 1
    : start + mark.length + note.length;
  view.dispatch({ selection: { anchor: end }, scrollIntoView: true });
  view.focus();
  return true;
}

/** The text of a footnote, with its indented lines. */
export function footnoteText(doc: Text, label: string): string | null {
  const start = `[^${label}]:`;
  for (let number = 1; number <= doc.lines; number += 1) {
    const { text } = doc.line(number);
    if (!text.startsWith(start)) continue;
    const lines = [text.slice(start.length).trim()];
    while (
      number < doc.lines &&
      /^(?: {2,}|\t)\S/.test(doc.line(number + 1).text)
    )
      lines.push(doc.line(++number).text.trim());
    return lines.join("\n");
  }
  return null;
}

/** Shows a footnote while the pointer rests on its number. */
export const footnotePeek = hoverTooltip((view, position) => {
  const line = view.state.doc.lineAt(position);
  for (const match of line.text.matchAll(LABEL)) {
    const from = line.from + match.index;
    const to = from + match[0].length;
    if (position < from || position > to) continue;
    // The note itself starts with the same sign.
    if (match.index === 0 && line.text[match[0].length] === ":") return null;
    const text = footnoteText(view.state.doc, match[1]);
    return {
      pos: from,
      end: to,
      above: true,
      create() {
        const dom = document.createElement("div");
        dom.className = "cm-copper-footnote";
        for (const part of (text ?? "This footnote has no text.").split("\n")) {
          const paragraph = document.createElement("p");
          paragraph.append(inlineMarkdown(part));
          dom.append(paragraph);
        }
        return { dom };
      },
    };
  }
  return null;
});
