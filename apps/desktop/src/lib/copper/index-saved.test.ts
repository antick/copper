import { expect, it, vi } from "vitest";
import { copper } from "@/lib/copper";
import { indexMovedFile, indexSavedFile } from "@/lib/copper/index-saved";

it("does not fail a save or a move when the index is busy", async () => {
  const busy = new Error("database is locked");
  const index = vi.spyOn(copper.search, "indexFile").mockRejectedValue(busy);
  const remove = vi
    .spyOn(copper.search, "removeIndexed")
    .mockResolvedValue(undefined);
  await indexSavedFile("v", "a.md");
  await indexMovedFile("v", "a.md", "b.md");
  expect(index.mock.calls).toEqual([
    ["v", "a.md"],
    ["v", "b.md"],
  ]);
  index.mockClear();
  await indexMovedFile("v", "gone.md");
  expect(remove).toHaveBeenLastCalledWith("v", "gone.md");
  expect(index).not.toHaveBeenCalled();
});
