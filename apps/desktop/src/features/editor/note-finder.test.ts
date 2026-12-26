import { expect, it, vi } from "vitest";
import { noteFinder } from "@/features/editor/note-finder";
import * as resolver from "../../../shared/link-resolver";

const tree = (path: string) => ({
  name: "",
  path: "",
  kind: "directory" as const,
  children: [
    { name: path, path, kind: "file" as const, fileKind: "markdown" as const },
  ],
});

it("builds the lookup again only for another list", () => {
  const build = vi.spyOn(resolver, "createNoteResolver");
  const first = tree("Harbor.md");
  const notes = [{ path: "Harbor.md", title: "The harbor" }];
  expect(noteFinder(first, notes)("Harbor#Food")).toBe("Harbor.md");
  expect(noteFinder(first, notes)("the harbor")).toBe("Harbor.md");
  expect(build).toHaveBeenCalledTimes(1);
  const next = tree("New.md");
  expect(noteFinder(next, undefined)("New")).toBe("New.md");
  expect(noteFinder(next, undefined)("Harbor")).toBeUndefined();
  expect(build).toHaveBeenCalledTimes(2);
});
