import { type PdfPlace, samePlace } from "./pdf-place";

/** Places before and after the one on screen, the nearest one last. */
export interface PdfHistory {
  back: readonly PdfPlace[];
  forward: readonly PdfPlace[];
}

export const EMPTY_HISTORY: PdfHistory = { back: [], forward: [] };
const MOST = 50;

/** A jump starts here. What was ahead is gone, as in a browser. */
export function leavePlace(history: PdfHistory, from: PdfPlace): PdfHistory {
  const last = history.back.at(-1);
  const back =
    last && samePlace(last, from)
      ? history.back
      : [...history.back, from].slice(-MOST);
  return { back, forward: [] };
}

/** One step back or forward. The place is null when there is no other one. */
export function stepHistory(
  history: PdfHistory,
  direction: "back" | "forward",
  now: PdfPlace,
): { history: PdfHistory; place: PdfPlace | null } {
  const from = [...history[direction]];
  let place = from.pop();
  // A jump to the same place is not a step.
  while (place && samePlace(place, now)) place = from.pop();
  if (!place) return { place: null, history: { ...history, [direction]: [] } };
  return {
    place,
    history:
      direction === "back"
        ? { back: from, forward: [...history.forward, now] }
        : { back: [...history.back, now], forward: from },
  };
}
