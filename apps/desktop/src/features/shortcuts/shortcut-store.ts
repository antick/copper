import { useSyncExternalStore } from "react";

/** Keys the user chose, by command. Empty text turns the shortcut off. */
export type ShortcutChanges = Readonly<Record<string, string>>;

let changes: ShortcutChanges = {};
let written = "";
const listeners = new Set<() => void>();

/** Reads the setting. A damaged one counts as no changes. */
export function parseShortcuts(text: string): ShortcutChanges {
  try {
    const value: unknown = JSON.parse(text || "{}");
    if (typeof value !== "object" || !value || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

export function applyShortcuts(text: string) {
  if (text === written) return;
  written = text;
  changes = parseShortcuts(text);
  for (const listener of listeners) listener();
}

export const shortcutChanges = () => changes;

export function onShortcutsChanged(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useShortcutChanges = () =>
  useSyncExternalStore(onShortcutsChanged, shortcutChanges);

/** The keys of a command: the user's own, or the ones it starts with. */
export const keysOf = (
  id: string,
  first: readonly string[] = [],
): readonly string[] =>
  id in changes ? (changes[id] ? [changes[id]] : []) : first;
