/**
 * Requests to play from a time, from links such as `Talk.webm#t=41`. A player
 * that shows takes it at once. Without one the request waits for the file.
 */
import { kindOfName } from "../../../shared/file-kinds";

const EVENT = "copper:media-time";
interface Asked {
  key: string;
  seconds: number;
  taken: boolean;
}
const pending = new Map<string, number>();
const keyOf = (vaultId: string, path: string) =>
  JSON.stringify([vaultId, path]);

/** The time in a link to sound or video, or null for other links. */
export function mediaTime(href: string): number | null {
  const [file = "", ...rest] = href.split("#");
  let name = file;
  try {
    name = decodeURIComponent(file);
  } catch {
    // A stray percent sign is part of the name.
  }
  const kind = kindOfName(name);
  if (kind !== "audio" && kind !== "video") return null;
  const seconds = /^t=(\d+(?:\.\d+)?)$/.exec(rest.join("#"))?.[1];
  return seconds === undefined ? null : Number(seconds);
}

/** Returns whether a player that shows has taken it. */
export function playFrom(
  vaultId: string,
  path: string,
  seconds: number,
): boolean {
  const key = keyOf(vaultId, path);
  const detail: Asked = { key, seconds, taken: false };
  window.dispatchEvent(new CustomEvent(EVENT, { detail }));
  if (!detail.taken) pending.set(key, seconds);
  return detail.taken;
}

/** Takes a request that waits, for a window without a player for the file. */
export function takeWaitingTime(vaultId: string, path: string) {
  const key = keyOf(vaultId, path);
  const seconds = pending.get(key);
  pending.delete(key);
  return seconds;
}

/** Lets a player take requests for its file, also one that waits. */
export function listenForMediaTime(
  vaultId: string,
  path: string,
  play: (seconds: number) => void,
) {
  const key = keyOf(vaultId, path);
  const waiting = takeWaitingTime(vaultId, path);
  if (waiting !== undefined) play(waiting);
  const listen = (event: Event) => {
    const { detail } = event as CustomEvent<Asked>;
    if (detail.taken || detail.key !== key) return;
    detail.taken = true;
    play(detail.seconds);
  };
  window.addEventListener(EVENT, listen);
  return () => window.removeEventListener(EVENT, listen);
}
