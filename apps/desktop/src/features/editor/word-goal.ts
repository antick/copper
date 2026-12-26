import { useSyncExternalStore } from "react";
import { localDay } from "../../../shared/local-day";

/** Days that are kept, for the streak. */
const DAYS = 400;

interface Written {
  /** Words that were added on each day. */
  days: Record<string, number>;
  /** Today's notes: the words each one had at first and has now. */
  today: { day: string; notes: Record<string, [first: number, now: number]> };
}

const keyOf = (vaultId: string) => `copper:written:${vaultId}`;
const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; value: Written }>();
const EMPTY: Written = { days: {}, today: { day: "", notes: {} } };

function read(vaultId: string): Written {
  const raw = localStorage.getItem(keyOf(vaultId));
  const known = cache.get(vaultId);
  if (known && known.raw === raw) return known.value;
  let value = EMPTY;
  try {
    const stored = JSON.parse(raw ?? "null") as Written | null;
    if (stored?.days && stored.today?.notes) value = stored;
  } catch {
    // Damaged counts start again.
  }
  cache.set(vaultId, { raw, value });
  return value;
}

/** Adds what a note says now to the words of today. */
export function countWritten(
  vaultId: string,
  path: string,
  words: number,
  day = localDay(new Date()),
) {
  const { days, today } = read(vaultId);
  const notes = today.day === day ? { ...today.notes } : {};
  const [first] = notes[path] ?? [words];
  if (notes[path]?.[1] === words) return;
  notes[path] = [first, words];
  // Words that were taken out of one note do not undo work in another.
  const added = Object.values(notes).reduce(
    (sum, [start, now]) => sum + Math.max(0, now - start),
    0,
  );
  const kept = Object.entries({ ...days, [day]: added })
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-DAYS);
  localStorage.setItem(
    keyOf(vaultId),
    JSON.stringify({ days: Object.fromEntries(kept), today: { day, notes } }),
  );
  for (const listener of listeners) listener();
}

/** Days in a row that reached the goal. Today counts once it does too. */
export function streak(
  days: Readonly<Record<string, number>>,
  goal: number,
  now = new Date(),
): number {
  const reached = (at: Date) => (days[localDay(at)] ?? 0) >= goal;
  const at = new Date(now);
  let count = 0;
  if (!reached(at)) at.setDate(at.getDate() - 1);
  while (reached(at)) {
    count += 1;
    at.setDate(at.getDate() - 1);
  }
  return count;
}

export const useWritten = (vaultId: string | undefined) =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => (vaultId ? read(vaultId).days : EMPTY.days),
  );
