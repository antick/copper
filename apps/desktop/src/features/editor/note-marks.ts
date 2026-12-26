/**
 * Keeps comments, phrase versions and cuts of notes in the Vault, so that they
 * travel with it. The page works with its own copy, and this module follows it.
 */
import { copper } from "@/lib/copper";
import { MARKS_RELOAD, MARKS_SAVED } from "./passage-notes";
import { annotatedPaths, passageKey } from "./passage-review";

const WAIT_MS = 600;

export interface Cut {
  id: string;
  text: string;
  /** Milliseconds since 1970. */
  when: number;
}

const cutsKey = (vaultId: string, path: string) =>
  `copper:cuts:${JSON.stringify([vaultId, path])}`;
const cutListeners = new Set<() => void>();
const cutCache = new Map<string, { raw: string | null; cuts: Cut[] }>();

const isCut = (value: unknown): value is Cut =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Cut).id === "string" &&
  typeof (value as Cut).text === "string" &&
  typeof (value as Cut).when === "number";

/** The same list for the same text, as external stores need it. */
export function cutsOf(vaultId: string, path: string): Cut[] {
  const key = cutsKey(vaultId, path);
  const raw = localStorage.getItem(key);
  const known = cutCache.get(key);
  if (known?.raw === raw) return known.cuts;
  let cuts: Cut[] = [];
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (Array.isArray(value)) cuts = value.filter(isCut);
  } catch {
    // Damaged cuts count as none.
  }
  cutCache.set(key, { raw, cuts });
  return cuts;
}

export function saveCuts(vaultId: string, path: string, cuts: Cut[]) {
  const key = cutsKey(vaultId, path);
  if (cuts.length) localStorage.setItem(key, JSON.stringify(cuts));
  else localStorage.removeItem(key);
  for (const listener of cutListeners) listener();
  keepMarks(vaultId, path);
}

export function onCuts(listener: () => void) {
  cutListeners.add(listener);
  return () => {
    cutListeners.delete(listener);
  };
}

/** What the Vault file of a note holds now. Empty text removes the file. */
function marksOf(vaultId: string, path: string): string {
  let passages: unknown[] = [];
  try {
    passages = JSON.parse(
      localStorage.getItem(passageKey(vaultId, path)) ?? "[]",
    );
  } catch {
    return "";
  }
  const cuts = cutsOf(vaultId, path);
  return passages.length || cuts.length
    ? JSON.stringify({ passages, cuts })
    : "";
}

const waiting = new Map<string, number>();
const written = new Map<string, string>();

/** Writes the marks of a note to the Vault after a pause in the changes. */
export function keepMarks(vaultId: string, path: string) {
  const key = passageKey(vaultId, path);
  window.clearTimeout(waiting.get(key));
  waiting.set(
    key,
    window.setTimeout(() => {
      waiting.delete(key);
      const marks = marksOf(vaultId, path);
      if (written.get(key) === marks) return;
      copper.files.saveMarks(vaultId, path, marks).then(
        () => written.set(key, marks),
        // The copy of the page stays, and the next change tries again.
        () => undefined,
      );
    }, WAIT_MS),
  );
}

/** Follows moved and removed notes, whose marks the page moved already. */
export function moveMarks(vaultId: string, from: string, to?: string) {
  const under = (path: string, root: string) =>
    path === root || path.startsWith(`${root}/`);
  const known = [...written.keys()].flatMap((key) => {
    const [owner, path] = JSON.parse(key.slice(key.indexOf("[")));
    return owner === vaultId ? [path as string] : [];
  });
  for (const path of known) {
    if (!under(path, from)) continue;
    const next = to && to + path.slice(from.length);
    const cuts = localStorage.getItem(cutsKey(vaultId, path));
    localStorage.removeItem(cutsKey(vaultId, path));
    if (next && cuts) localStorage.setItem(cutsKey(vaultId, next), cuts);
    keepMarks(vaultId, path);
    if (next) keepMarks(vaultId, next);
  }
}

/** Takes over the marks in the Vault. Its files win over the page's copy. */
export async function loadMarks(vaultId: string) {
  const saved = await copper.files.loadMarks(vaultId);
  const inVault = new Set<string>();
  for (const { path, marks } of saved) {
    inVault.add(path);
    const key = passageKey(vaultId, path);
    // A change that is still on its way out is newer.
    if (waiting.has(key)) continue;
    const given = marks as { passages?: unknown; cuts?: unknown } | null;
    const passages = Array.isArray(given?.passages) ? given.passages : [];
    const cuts = Array.isArray(given?.cuts) ? given.cuts.filter(isCut) : [];
    const before = marksOf(vaultId, path);
    if (passages.length) localStorage.setItem(key, JSON.stringify(passages));
    else localStorage.removeItem(key);
    const cutKey = cutsKey(vaultId, path);
    if (cuts.length) localStorage.setItem(cutKey, JSON.stringify(cuts));
    else localStorage.removeItem(cutKey);
    const now = marksOf(vaultId, path);
    written.set(key, now);
    if (now !== before)
      window.dispatchEvent(new CustomEvent(MARKS_RELOAD, { detail: key }));
  }
  for (const listener of cutListeners) listener();
  for (const path of annotatedPaths(vaultId)) {
    if (inVault.has(path)) continue;
    const key = passageKey(vaultId, path);
    if (written.get(key)) {
      // The file was there before, so it was removed on another computer.
      written.delete(key);
      localStorage.removeItem(key);
      window.dispatchEvent(new CustomEvent(MARKS_RELOAD, { detail: key }));
    }
    // Comments from before Copper kept them in the Vault move there now.
    else keepMarks(vaultId, path);
  }
}

/** Loads the marks of a Vault and keeps both sides the same from then on. */
export function followMarks(vaultId: string) {
  const load = () =>
    // Without the files, the copy of the page goes on working.
    void loadMarks(vaultId).catch(() => undefined);
  const saved = (event: Event) => {
    const key = (event as CustomEvent<string>).detail;
    const [owner, path] = JSON.parse(key.slice(key.indexOf("[")));
    if (owner === vaultId) keepMarks(vaultId, path);
  };
  load();
  window.addEventListener("focus", load);
  window.addEventListener(MARKS_SAVED, saved);
  return () => {
    window.removeEventListener("focus", load);
    window.removeEventListener(MARKS_SAVED, saved);
  };
}
