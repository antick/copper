import { Text } from "@codemirror/state";
import { copper } from "@/lib/copper";
import { documentDraftKey, readDocumentDraft } from "./document-drafts";
import { moveMarks } from "./note-marks";
import { loadPassages, matches, type Passage } from "./passage-notes";

const prefix = "copper:annotations:";
export const passageKey = (vaultId: string, path: string) =>
  prefix + JSON.stringify([vaultId, path]);

// Suggestions stay in the current renderer while opening the target editor.
interface Suggestion {
  row: Passage;
  replacement: string;
}
const pending = new Map<string, Map<string, Suggestion>>();
let openKey: string | undefined;

export function requestReview(vaultId: string, path: string) {
  openKey = passageKey(vaultId, path);
}
export function takeReview(vaultId: string, path: string) {
  if (openKey !== passageKey(vaultId, path)) return false;
  openKey = undefined;
  return true;
}

export function pendingAnswer(key: string, row: Passage) {
  const suggestion = pending.get(key)?.get(row.id);
  return suggestion?.row.instruction === row.instruction &&
    suggestion.row.quote === row.quote
    ? suggestion.replacement
    : "";
}

export function recordAnswer(key: string, row: Passage, replacement: string) {
  // A cross-note review can finish after the target was trashed or replaced.
  if (
    replacement &&
    !loadPassages(localStorage.getItem(key)).some(
      (saved) => saved.id === row.id,
    )
  )
    return;
  const answers = pending.get(key) ?? new Map<string, Suggestion>();
  if (replacement) answers.set(row.id, { row, replacement });
  else answers.delete(row.id);
  if (answers.size) pending.set(key, answers);
  else pending.delete(key);
}

/** Notes with something in the page’s own store. Comments by default. */
export function annotatedPaths(vaultId: string, start = prefix) {
  const paths: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(start)) continue;
    try {
      const [owner, path] = JSON.parse(key.slice(start.length));
      if (owner === vaultId && typeof path === "string") paths.push(path);
    } catch {
      /* Ignore unrelated malformed keys. */
    }
  }
  return paths.sort();
}

export async function trashWithPassages(vaultId: string, path: string) {
  await copper.files.trash(vaultId, path);
  moveMarks(vaultId, path);
  try {
    for (const note of annotatedPaths(vaultId)) {
      if (note !== path && !note.startsWith(`${path}/`)) continue;
      const key = passageKey(vaultId, note);
      pending.delete(key);
      if (openKey === key) openKey = undefined;
      localStorage.removeItem(key);
    }
  } catch {
    return "Couldn’t remove local annotations.";
  }
  return "";
}

export function renamePassages(vaultId: string, from: string, to: string) {
  if (from === to) return "";
  // The files in the Vault follow once the page moved its own copy.
  queueMicrotask(() => moveMarks(vaultId, from, to));
  const paths = annotatedPaths(vaultId);
  const under = (path: string, root: string) =>
    path === root || path.startsWith(`${root}/`);
  const displaced: string[] = [];
  const failed = new Set<string>();
  // A path reused after an external move can still have local records. Keep
  // those outside the active review list, even if the incoming note has none.
  for (const path of paths.filter((path) => under(path, to))) {
    const key = passageKey(vaultId, path);
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      const backup =
        "copper:annotation-backup:" +
        JSON.stringify([vaultId, path, crypto.randomUUID()]);
      localStorage.setItem(backup, raw);
      localStorage.removeItem(key);
      pending.delete(key);
      if (openKey === key) openKey = undefined;
      displaced.push(path);
    } catch {
      failed.add(path);
    }
  }
  for (const path of paths.filter((path) => under(path, from))) {
    const next = to + path.slice(from.length);
    if (failed.has(next)) continue;
    const source = passageKey(vaultId, path);
    const target = passageKey(vaultId, next);
    try {
      const raw = localStorage.getItem(source);
      if (raw === null) continue;
      if (localStorage.getItem(target) !== null) {
        failed.add(next);
        continue;
      }
      localStorage.setItem(target, raw);
      localStorage.removeItem(source);
      const answers = pending.get(source);
      if (answers) {
        pending.set(target, answers);
        pending.delete(source);
      }
      if (openKey === source) openKey = target;
    } catch {
      failed.add(next);
    }
  }
  return [
    displaced.length
      ? `Backed up previous local annotations separately for ${displaced.join(", ")}.`
      : "",
    failed.size
      ? `Couldn’t move local annotations for ${[...failed].join(", ")}. Check device storage.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function otherNotes(vaultId: string, current: string) {
  const others = [];
  const unreadable: string[] = [];
  for (const path of annotatedPaths(vaultId)) {
    if (path === current) continue;
    const key = passageKey(vaultId, path);
    try {
      const rows = loadPassages(localStorage.getItem(key)).filter(
        (row) => !row.versions,
      );
      if (rows.length) others.push({ path, key, rows });
    } catch {
      unreadable.push(path);
    }
  }
  return {
    others,
    warning: unreadable.length
      ? `Couldn’t read annotations for ${unreadable.join(", ")}.`
      : "",
  };
}

export function stillAnnotated(key: string, row: Passage) {
  return loadPassages(localStorage.getItem(key)).some(
    (saved) =>
      saved.id === row.id &&
      saved.from === row.from &&
      saved.instruction === row.instruction &&
      saved.quote === row.quote,
  );
}

export async function passageMatchesFile(
  vaultId: string,
  path: string,
  row: Passage,
) {
  if (!stillAnnotated(passageKey(vaultId, path), row)) return false;
  const key = documentDraftKey(vaultId, path);
  const draft = readDocumentDraft(key);
  const contents =
    draft?.contents ?? (await copper.files.read(vaultId, path))[0];
  // A new edit may have arrived while the file read was pending.
  const latest = readDocumentDraft(key)?.contents ?? contents;
  return matches(Text.of(latest.split(/\r\n?|\n/)), row);
}
