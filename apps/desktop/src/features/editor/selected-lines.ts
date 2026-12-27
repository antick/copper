import type { EditorState, SelectionRange } from "@codemirror/state";

/**
 * The first and last line of a selection. One that ends at the start of a line
 * shows nothing of it, so the line before is the last one.
 */
export function selectedLinesOf(
  { doc }: EditorState,
  { from, to }: SelectionRange,
) {
  return { first: doc.lineAt(from), last: doc.lineAt(to > from ? to - 1 : to) };
}
