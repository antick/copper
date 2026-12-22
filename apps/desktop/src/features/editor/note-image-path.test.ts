import { describe, expect, it } from "vitest";
import {
  loadFirstCandidate,
  noteImageCandidates,
} from "@/features/editor/note-image-path";

describe("note image paths", () => {
  it("tries the note's folder first, then the Vault root", () => {
    expect(noteImageCandidates("Inbox/a.md", "icon.png")).toEqual([
      "Inbox/icon.png",
      "icon.png",
    ]);
    expect(
      noteImageCandidates("Inbox/a.md", "attachments/b%20c.png?x=1"),
    ).toEqual(["Inbox/attachments/b c.png", "attachments/b c.png"]);
    expect(noteImageCandidates("a.md", "icon.png")).toEqual(["icon.png"]);
    expect(
      noteImageCandidates("Daily/today.md", "../attachments/a.png"),
    ).toEqual(["attachments/a.png"]);
  });

  it("refuses references that leave the Vault", () => {
    expect(noteImageCandidates("a.md", "../outside.png")).toEqual([]);
    expect(noteImageCandidates("Inbox/a.md", "../../outside.png")).toEqual([]);
  });

  it("loads the first readable candidate and reports a failure otherwise", async () => {
    const load = async (path: string) => {
      if (path === "icon.png") return "url";
      throw new Error(`missing ${path}`);
    };
    await expect(
      loadFirstCandidate(["Inbox/icon.png", "icon.png"], load),
    ).resolves.toBe("url");
    await expect(loadFirstCandidate(["x.png"], load)).rejects.toThrow(
      "missing x.png",
    );
    await expect(loadFirstCandidate([], load)).rejects.toThrow();
  });
});
