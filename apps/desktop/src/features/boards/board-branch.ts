import type { Box } from "@/features/boards/board-guides";

/** Size of a card that is added with the keyboard. */
export const BRANCH_CARD = { width: 200, height: 80 };
const BESIDE = 80;
const BELOW = 24;

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width + BELOW / 2 &&
  b.x < a.x + a.width + BELOW / 2 &&
  a.y < b.y + b.height + BELOW / 2 &&
  b.y < a.y + a.height + BELOW / 2;

/** Moves a new card down until it covers no other one. */
function free(box: Box, others: readonly Box[]): Box {
  let next = box;
  for (;;) {
    const hit = others.find((other) => overlaps(next, other));
    if (!hit) return next;
    next = { ...next, y: hit.y + hit.height + BELOW };
  }
}

/** Right of its parent and below the cards that are there already. */
export const childPlace = (parent: Box, others: readonly Box[]): Box =>
  free(
    {
      ...BRANCH_CARD,
      x: parent.x + parent.width + BESIDE,
      y: parent.y + (parent.height - BRANCH_CARD.height) / 2,
    },
    others,
  );

export const siblingPlace = (card: Box, others: readonly Box[]): Box =>
  free({ ...BRANCH_CARD, x: card.x, y: card.y + card.height + BELOW }, others);
