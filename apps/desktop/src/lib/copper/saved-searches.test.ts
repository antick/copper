import { describe, expect, it } from "vitest";
import {
  MAX_SAVED_SEARCHES,
  newSavedSearchId,
  normalizePinnedSearches,
  normalizeSavedSearches,
} from "@/lib/copper/saved-searches";

describe("normalizeSavedSearches", () => {
  it("keeps valid searches in order and drops broken or duplicate ones", () => {
    expect(
      normalizeSavedSearches([
        { id: "a", name: " Ideas ", query: " idea " },
        { id: "a", name: "Again", query: "again" },
        { id: "b", name: "", query: "draft" },
        { id: "c", name: "Empty", query: "   " },
        { name: "No id", query: "x" },
        "text",
        null,
      ]),
    ).toEqual([
      { id: "a", name: "Ideas", query: "idea" },
      { id: "b", name: "draft", query: "draft" },
    ]);
  });

  it("returns an empty list for anything but an array", () => {
    expect(normalizeSavedSearches(undefined)).toEqual([]);
    expect(normalizeSavedSearches({ id: "a" })).toEqual([]);
  });

  it("limits the number of searches", () => {
    const many = Array.from({ length: MAX_SAVED_SEARCHES + 5 }, (_, index) => ({
      id: `s${index}`,
      name: `S${index}`,
      query: `q${index}`,
    }));
    expect(normalizeSavedSearches(many)).toHaveLength(MAX_SAVED_SEARCHES);
  });
});

describe("normalizePinnedSearches", () => {
  it("keeps pinned ids of existing searches once, in pinned order", () => {
    const searches = normalizeSavedSearches([
      { id: "a", name: "A", query: "a" },
      { id: "b", name: "B", query: "b" },
    ]);
    expect(
      normalizePinnedSearches(["b", "gone", "a", "b", 3], searches),
    ).toEqual(["b", "a"]);
    expect(normalizePinnedSearches("a", searches)).toEqual([]);
  });
});

describe("newSavedSearchId", () => {
  it("creates an id that no saved search uses", () => {
    const id = newSavedSearchId([{ id: "search-a", name: "A", query: "a" }]);
    expect(id).toMatch(/^search-[a-z0-9]+$/);
    expect(id).not.toBe("search-a");
  });
});
