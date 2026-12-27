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

const CUTS = "copper:cuts:";
const cutsKey = (vaultId: string, path: string) =>
  `${CUTS}${JSON.stringify([vaultId, path])}`;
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

const timers = new Map<string, number>();
/**
 * What every window has to know about the marks of a note. The windows share
 * one store, so this is in it: a change that is not in the Vault yet, and that
 * the marks were in the Vault. Without the second, marks that were removed on
 * another computer look like ones that were never saved.
 */
const PENDING = "copper:marks-pending:";
const KEPT = "copper:marks-kept:";
const signOf = (kind: string, vaultId: string, path: string) =>
  `${kind}${JSON.stringify([vaultId, path])}`;
const getSign = (kind: string, vaultId: string, path: string) =>
  localStorage.getItem(signOf(kind, vaultId, path));
function setSign(kind: string, vaultId: string, path: string, value: string) {
  try {
    if (value) localStorage.setItem(signOf(kind, vaultId, path), value);
    else localStorage.removeItem(signOf(kind, vaultId, path));
  } catch {
    // A full store must not stop the marks themselves.
  }
}

/** Writes the marks of a note to the Vault after a pause in the changes. */
export function keepMarks(vaultId: string, path: string) {
  const key = passageKey(vaultId, path);
  const change = crypto.randomUUID();
  setSign(PENDING, vaultId, path, change);
  window.clearTimeout(timers.get(key));
  timers.set(
    key,
    window.setTimeout(() => {
      timers.delete(key);
      const marks = marksOf(vaultId, path);
      copper.files.saveMarks(vaultId, path, marks).then(
        () => {
          setSign(KEPT, vaultId, path, marks && change);
          // A later change, also in another window, is still on its way.
          if (getSign(PENDING, vaultId, path) === change)
            setSign(PENDING, vaultId, path, "");
        },
        // The copy of the page stays, and the next look at the Vault tries again.
        () => undefined,
      );
    }, WAIT_MS),
  );
}

/** Follows moved and removed notes, whose marks the page moved already. */
export function moveMarks(vaultId: string, from: string, to?: string) {
  const known = new Set(
    [undefined, CUTS, KEPT, PENDING].flatMap((kind) =>
      annotatedPaths(vaultId, kind),
    ),
  );
  for (const path of known) {
    if (path !== from && !path.startsWith(`${from}/`)) continue;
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
  const pending = new Set(annotatedPaths(vaultId, PENDING));
  const kept = new Map(
    annotatedPaths(vaultId, KEPT).map((path) => [
      path,
      getSign(KEPT, vaultId, path),
    ]),
  );
  const saved = await copper.files.loadMarks(vaultId);
  /** A change that went out meanwhile, from any window, is newer. */
  const isNewer = (path: string) =>
    pending.has(path) ||
    timers.has(passageKey(vaultId, path)) ||
    getSign(PENDING, vaultId, path) !== null ||
    getSign(KEPT, vaultId, path) !== (kept.get(path) ?? null);
  const inVault = new Set<string>();
  for (const { path, marks, damaged } of saved) {
    inVault.add(path);
    if (damaged || isNewer(path)) continue;
    if (!kept.has(path)) setSign(KEPT, vaultId, path, "found");
    const key = passageKey(vaultId, path);
    const given = marks as { passages?: unknown; cuts?: unknown } | null;
    const passages = Array.isArray(given?.passages) ? given.passages : [];
    const cuts = Array.isArray(given?.cuts) ? given.cuts.filter(isCut) : [];
    const old = marksOf(vaultId, path);
    if (passages.length) localStorage.setItem(key, JSON.stringify(passages));
    else localStorage.removeItem(key);
    const cutKey = cutsKey(vaultId, path);
    if (cuts.length) localStorage.setItem(cutKey, JSON.stringify(cuts));
    else localStorage.removeItem(cutKey);
    if (marksOf(vaultId, path) !== old)
      window.dispatchEvent(new CustomEvent(MARKS_RELOAD, { detail: key }));
  }
  const here = [undefined, CUTS, KEPT].flatMap((kind) =>
    annotatedPaths(vaultId, kind),
  );
  for (const path of new Set(here)) {
    if (inVault.has(path) || isNewer(path)) continue;
    if (kept.has(path)) {
      // The file was there before, so it was removed on another computer.
      const key = passageKey(vaultId, path);
      localStorage.removeItem(key);
      localStorage.removeItem(cutsKey(vaultId, path));
      setSign(KEPT, vaultId, path, "");
      window.dispatchEvent(new CustomEvent(MARKS_RELOAD, { detail: key }));
    }
    // Comments from before Copper kept them in the Vault move there now.
    else keepMarks(vaultId, path);
  }
  // A window can close before its last change is in the Vault.
  for (const path of annotatedPaths(vaultId, PENDING))
    if (!timers.has(passageKey(vaultId, path))) keepMarks(vaultId, path);
  for (const listener of cutListeners) listener();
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
  /** Another window changed the cuts. Editors follow their comments alone. */
  const elsewhere = ({ key }: StorageEvent) => {
    if (key?.startsWith(CUTS)) for (const listener of cutListeners) listener();
  };
  load();
  window.addEventListener("focus", load);
  window.addEventListener("storage", elsewhere);
  window.addEventListener(MARKS_SAVED, saved);
  return () => {
    window.removeEventListener("focus", load);
    window.removeEventListener("storage", elsewhere);
    window.removeEventListener(MARKS_SAVED, saved);
  };
}
