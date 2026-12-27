import { expect, it } from "vitest";
import { noteWindowArgument, readNoteWindow } from "../../shared/note-window";
import {
  defaultPreferences,
  normalizePreferences,
} from "../../shared/preferences";
import { desktopEntry } from "../native/autostart";

it("hands a note to its window as one argument", () => {
  const target = { vaultId: "v1", path: "Ünï/a b=c.md", float: true };
  const argument = noteWindowArgument(target);
  expect(argument).not.toMatch(/\s/);
  expect(readNoteWindow(["electron", argument])).toEqual(target);
  expect(readNoteWindow(["electron", "--copper-note=%7Bbad"])).toBeUndefined();
  expect(readNoteWindow(["--copper-note=%7B%7D"])).toBeUndefined();
  expect(readNoteWindow([])).toBeUndefined();
});

it("writes a login entry that a desktop can read", () => {
  expect(desktopEntry('/opt/My $App/100%"x')).toContain(
    'Exec="/opt/My \\$App/100%%\\"x" --background\n',
  );
});

it("keeps only settings of the right kind", () => {
  expect(
    normalizePreferences({ wordGoal: "5", vimKeys: true, mcpAccess: "all" }),
  ).toEqual({ ...defaultPreferences, vimKeys: true });
  expect(normalizePreferences({ wordGoal: 300 }).wordGoal).toBe(300);
});
