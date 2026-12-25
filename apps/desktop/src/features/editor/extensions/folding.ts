import { foldGutter, foldKeymap, foldService } from "@codemirror/language";
import { Prec } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { headingSection } from "@/features/editor/extensions/block-move";
import { drawnBoards } from "@/features/editor/extensions/task-boards";

/**
 * Folds a heading's section with the task boards in it. The columns of a drawn
 * board are headings too, and would end the section inside the board.
 */
const sectionsWithBoards = foldService.of((state, from, to) => {
  if (!drawnBoards(state).length) return null;
  const section = headingSection(state, from);
  return section && section.to > to ? { from: to, to: section.to } : null;
});

export function folding(showGutter = true) {
  return [
    showGutter ? foldGutter() : [],
    Prec.high(sectionsWithBoards),
    keymap.of(foldKeymap),
  ];
}
