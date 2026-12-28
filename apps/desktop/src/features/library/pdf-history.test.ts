import { expect, it } from "vitest";
import {
  EMPTY_HISTORY,
  leavePlace,
  stepHistory,
} from "@/features/library/pdf-history";

const at = (page: number, y = 0) => ({ page, x: 0, y });

it("goes back to where jumps started, and forward again", () => {
  let history = leavePlace(EMPTY_HISTORY, at(5, 0.4));
  history = leavePlace(history, at(9));
  const back = stepHistory(history, "back", at(2));
  expect(back.place).toEqual(at(9));
  const again = stepHistory(back.history, "back", at(9));
  expect(again.place).toEqual(at(5, 0.4));
  expect(stepHistory(again.history, "back", at(5, 0.4)).place).toBeNull();
  const forward = stepHistory(again.history, "forward", at(5, 0.4));
  expect(forward.place).toEqual(at(9));
  expect(stepHistory(forward.history, "forward", at(9)).place).toEqual(at(2));
});

it("forgets what was ahead after a new jump", () => {
  const { history } = stepHistory(
    leavePlace(EMPTY_HISTORY, at(1)),
    "back",
    at(4),
  );
  expect(history.forward).toHaveLength(1);
  expect(leavePlace(history, at(1)).forward).toEqual([]);
});

it("skips jumps that did not move, and keeps a limited number", () => {
  const same = leavePlace(leavePlace(EMPTY_HISTORY, at(3)), at(3, 0.004));
  expect(same.back).toHaveLength(1);
  // The only place is the one on screen, so there is nothing to go back to.
  expect(stepHistory(same, "back", at(3))).toEqual({
    place: null,
    history: EMPTY_HISTORY,
  });
  let long = EMPTY_HISTORY;
  for (let page = 1; page <= 80; page += 1) long = leavePlace(long, at(page));
  expect(long.back).toHaveLength(50);
  expect(long.back.at(-1)).toEqual(at(80));
});
