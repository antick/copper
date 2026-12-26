import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import {
  fenceBlocksOf,
  lineFenceRole,
} from "@/features/editor/extensions/fence-blocks";
import { frontmatterEnd } from "@/features/editor/extensions/live-preview-decorations";
import { drawnBoards } from "@/features/editor/extensions/task-boards";

export interface NoteHeading {
  level: number;
  text: string;
  from: number;
}

const HEADING = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;

/** Headings of a note in order, without the ones in code or properties. */
export function noteHeadings(state: EditorState): NoteHeading[] {
  const { doc } = state;
  const fences = fenceBlocksOf(state);
  const skip = frontmatterEnd(doc);
  // The columns of a drawn board are not sections of the note.
  const boards = drawnBoards(state);
  const headings: NoteHeading[] = [];
  for (let number = 1; number <= doc.lines; number += 1) {
    const line = doc.line(number);
    if (line.from <= skip) continue;
    if (boards.some(({ from, to }) => line.from >= from && line.to <= to))
      continue;
    const match = HEADING.exec(line.text);
    if (!match?.[2] || lineFenceRole(fences, number, doc.lines)) continue;
    headings.push({
      level: match[1].length,
      text: match[2],
      from: line.from,
    });
  }
  return headings;
}

/** The heading whose section holds a position. */
export function headingAt(
  headings: readonly NoteHeading[],
  position: number,
): NoteHeading | undefined {
  return headings.filter((heading) => heading.from <= position).at(-1);
}

/** Puts the cursor on a heading and brings it to the top. */
export function goToHeading(view: EditorView, from: number) {
  const line = view.state.doc.lineAt(from);
  view.dispatch({
    selection: { anchor: line.to },
    effects: EditorView.scrollIntoView(line.from, { y: "start", yMargin: 12 }),
  });
  view.focus();
}

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[*_`~]/g, "")
    .replace(/[\s-]+/g, " ")
    .trim();

/** Finds the heading a link such as `[[Note#Heading]]` names. */
export function findHeading(state: EditorState, name: string) {
  return headingResolver(noteHeadings(state))(name);
}

export function headingResolver(headings: NoteHeading[]) {
  const exact = new Map<string, NoteHeading>();
  const normalized = new Map<string, NoteHeading>();
  for (const heading of headings) {
    const key = plain(heading.text);
    if (!exact.has(heading.text)) exact.set(heading.text, heading);
    if (!normalized.has(key)) normalized.set(key, heading);
  }
  return (name: string) => exact.get(name) ?? normalized.get(plain(name));
}
