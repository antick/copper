import { parseHabits } from "../../shared/habits";
import {
  moveInReview,
  parseReview,
  removeFromReview,
} from "../../shared/note-review";
import { VAULT_FILE_CHANGED, vaultFileText } from "../../shared/vault-file";
import { normalizeRelative, toPosix } from "./path";
import { revisedFile } from "./revised-file";

const conflict = {
  code: VAULT_FILE_CHANGED,
  message: "The file changed on disk. Nothing was overwritten.",
};
export const reviewFile = revisedFile("review.json", parseReview, conflict);
export const habitsFile = revisedFile("habits.json", parseHabits, conflict);

const placeOf = (path: string) => toPosix(normalizeRelative(path));

/** The schedules of a moved note or folder go along. In Trash they end. */
export function followReview(root: string, from: string, to?: string): void {
  try {
    const { data, revision } = reviewFile.read(root);
    if (!data) return;
    const next =
      to === undefined
        ? removeFromReview(data, placeOf(from))
        : moveInReview(data, placeOf(from), placeOf(to));
    if (next !== data) reviewFile.write(root, vaultFileText(next), revision);
  } catch (error) {
    // The file is moved already, which matters more than its schedule.
    console.error("Couldn’t follow the note in review:", error);
  }
}
