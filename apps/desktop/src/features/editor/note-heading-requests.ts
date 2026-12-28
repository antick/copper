import { stopWaitingForStart } from "@/features/library/reading-place";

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
  stopWaitingForStart(vaultId, path);
  window.dispatchEvent(new Event(NOTE_HEADING_EVENT));
}

export function takeNoteHeading(vaultId: string, path: string) {
  const key = keyFor(vaultId, path);
  const heading = pending.get(key);
  pending.delete(key);
  return heading;
}

export interface NoteLine {
  line: number;
  /** Text of the line, to find it again after it moved. */
  raw: string;
  partial?: boolean;
  column?: number;
}
const lines = new Map<string, NoteLine>();

/** Shows a line of a note in the same way. */
export function requestNoteLine(vaultId: string, path: string, line: NoteLine) {
  // The editor has no Windows line endings, but the file can.
  const raw = line.raw.replace(/\r$/, "");
  lines.set(keyFor(vaultId, path), { ...line, raw });
  stopWaitingForStart(vaultId, path);
  window.dispatchEvent(new Event(NOTE_HEADING_EVENT));
}

export function takeNoteLine(vaultId: string, path: string) {
  const key = keyFor(vaultId, path);
  const line = lines.get(key);
  lines.delete(key);
  return line;
}
