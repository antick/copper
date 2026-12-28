import { expect, it } from "vitest";
import { searchWords } from "@/features/search/passage-results";
import type { Passage } from "../../../shared/passage-search";

const passage = (match: string) =>
  ({ page: 1, text: "", from: 0, to: 0, column: 0, match }) as Passage;

it("marks no short words beside longer ones", () => {
  expect(
    searchWords("how to grow a tomato -frost", passage("tomatoes")),
  ).toEqual(["how", "grow", "tomato", "tomatoes"]);
  expect(searchWords("рост и развитие", passage("рост"))).toEqual([
    "рост",
    "развитие",
  ]);
  expect(searchWords("한국 여행사 阳光", passage("한국"))).toHaveLength(3);
  // Without a longer word, or in another script, they are all there is.
  expect(searchWords("to a", passage("to"))).toEqual(["to", "a"]);
  expect(searchWords("阳光", passage(""))).toEqual(["阳光"]);
  expect(searchWords("a b", passage("a b"), true)).toEqual(["a b"]);
});
