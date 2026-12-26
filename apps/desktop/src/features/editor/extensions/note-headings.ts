import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { frontmatterEnd } from "@/features/editor/extensions/live-preview-decorations";
import { drawnBoards } from "@/features/editor/extensions/task-boards";
import { headingResolver, markdownHeadings } from "../heading-resolver";

export interface NoteHeading {
  level: number;
  text: string;
  label: string;
  from: number;
  id: string | null;
}

/** Source mode exposes board columns in the outline, but never as section targets. */
export function noteHeadings(state: EditorState): NoteHeading[] {
  const { doc } = state;
  const skip = frontmatterEnd(doc);
  const offset = skip < 0 ? 0 : doc.lineAt(skip).number;
  const boards = drawnBoards(state);
  return markdownHeadings(doc.sliceString(skip + 1)).flatMap(
    ({ line, level, text, label, id }) => {
      const from = doc.line(line + offset + 1).from;
      if (boards.some((board) => from >= board.from && from < board.to))
        return [];
      return [{ from, level, text, label, id }];
    },
  );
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

/** Finds the heading a link such as `[[Note#Heading]]` names. */
export function findHeading(state: EditorState, name: string) {
  return headingResolver(noteHeadings(state))(name);
}
