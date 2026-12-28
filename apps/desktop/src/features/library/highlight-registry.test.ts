import { afterEach, expect, it, vi } from "vitest";
import {
  clearHighlightGroups,
  setHighlightGroup,
} from "@/features/library/highlight-registry";

afterEach(() => vi.unstubAllGlobals());

it("keeps a highlight for each color and drops the empty ones", () => {
  const registry = new Map<string, { ranges: Range[] }>();
  vi.stubGlobal("CSS", { highlights: registry });
  vi.stubGlobal(
    "Highlight",
    class {
      ranges: Range[];
      constructor(...ranges: Range[]) {
        this.ranges = ranges;
      }
    },
  );
  const [one, two, three] = [1, 2, 3].map(() => document.createRange());
  setHighlightGroup("a:1", [
    { range: one, color: "yellow" },
    { range: two, color: "green" },
  ]);
  setHighlightGroup("b:1", [{ range: three, color: "green" }]);
  expect(registry.get("copper-pdf-highlight")?.ranges).toEqual([one]);
  expect(registry.get("copper-pdf-highlight-green")?.ranges).toHaveLength(2);
  clearHighlightGroups("a:");
  expect([...registry.keys()]).toEqual(["copper-pdf-highlight-green"]);
  setHighlightGroup("b:1", []);
  expect(registry.size).toBe(0);
});
