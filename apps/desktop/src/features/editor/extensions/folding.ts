import { foldGutter, foldKeymap, foldService } from "@codemirror/language";
import { Prec } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { blockAtLine } from "@/features/editor/extensions/block-move";
import { drawnBoards } from "@/features/editor/extensions/task-boards";

/**
 * Folds a heading's section with the task boards in it. The columns of a drawn
 * board are headings too, and would end the section inside the board.
 */
const sectionsWithBoards = foldService.of((state, from, to) => {
  if (!drawnBoards(state).length) return null;
  const line = state.doc.lineAt(from);
  if (!/^ {0,3}#{1,6}\s/.test(line.text)) return null;
  const block = blockAtLine(state, line.number);
  const section = block?.siblings[block.index];
  return section?.from === from && section.to > to
    ? { from: to, to: section.to }
    : null;
});

export function folding(showGutter = true) {
  return [
    showGutter ? foldGutter() : [],
    Prec.high(sectionsWithBoards),
    keymap.of(foldKeymap),
  ];
}
