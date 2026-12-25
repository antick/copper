/**
 * Requests to show a heading from links such as `[[Note#Heading]]`. A request
 * waits here until the editor of that note takes it, so it also works when the
 * link opens the note.
 */
export const NOTE_HEADING_EVENT = "copper:note-heading";

const pending = new Map<string, string>();
const keyFor = (vaultId: string, path: string) =>
  JSON.stringify([vaultId, path]);

export function requestNoteHeading(
  vaultId: string,
  path: string,
  heading: string,
) {
  pending.set(keyFor(vaultId, path), heading);
  window.dispatchEvent(new Event(NOTE_HEADING_EVENT));
}

export function takeNoteHeading(vaultId: string, path: string) {
  const key = keyFor(vaultId, path);
  const heading = pending.get(key);
  pending.delete(key);
  return heading;
}
