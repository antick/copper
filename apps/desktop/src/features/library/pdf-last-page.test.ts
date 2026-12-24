import { expect, it } from "vitest";
import {
  renameSavedPages,
  savedPage,
  savePage,
} from "@/features/library/pdf-last-page";

it("follows a renamed PDF or folder, in its own Vault only", () => {
  localStorage.clear();
  savePage("v", "Library/a.pdf", 80);
  savePage("v", "Library2/b.pdf", 3);
  savePage("other", "Library/a.pdf", 5);
  renameSavedPages("v", "Library/a.pdf", "Library/c.pdf");
  expect(savedPage("v", "Library/a.pdf")).toBeNull();
  renameSavedPages("v", "Library", "Papers/2026");
  expect(savedPage("v", "Papers/2026/c.pdf")).toBe(80);
  expect(savedPage("v", "Library2/b.pdf")).toBe(3);
  expect(savedPage("other", "Library/a.pdf")).toBe(5);
});
