import { renamePassages } from "@/features/editor/passage-review";
import type { NoteMoved } from "../../../shared/note-window";

export type { NoteMoved };

/** Sent when Copper put a note in another place, so its open tabs follow it. */
export const NOTE_MOVED_EVENT = "copper:note-moved";

/** Tabs, favorites and comments follow a moved note. Returns a warning. */
export function tellNoteMoved(detail: NoteMoved): string {
  const event = new CustomEvent<NoteMoved>(NOTE_MOVED_EVENT, {
    detail,
    cancelable: true,
  });
  // The main window takes the event. In the window of a note, nobody does.
  if (!window.dispatchEvent(event)) return "";
  try {
    return renamePassages(detail.vaultId, detail.from, detail.to);
  } catch {
    return "Couldn’t access local annotations. Check device storage.";
  }
}
