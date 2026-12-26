import { Text } from "@codemirror/state";
import { showNotice } from "@/components/shell/notice";
import { copper } from "@/lib/copper";
import { documentDraftKey, readDocumentDraft } from "./document-drafts";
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

export function annotatedPaths(vaultId: string) {
  const paths: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const [owner, path] = JSON.parse(key.slice(prefix.length));
      if (owner === vaultId && typeof path === "string") paths.push(path);
    } catch {
      /* Ignore unrelated malformed keys. */
    }
  }
  return paths.sort();
}

export async function trashWithPassages(vaultId: string, path: string) {
  await copper.files.trash(vaultId, path);
  try {
    for (const note of annotatedPaths(vaultId)) {
      if (note !== path && !note.startsWith(`${path}/`)) continue;
      const key = passageKey(vaultId, note);
      pending.delete(key);
      if (openKey === key) openKey = undefined;
      localStorage.removeItem(key);
    }
  } catch {
    showNotice({
      text: "Moved to Trash, but couldn’t remove local annotations.",
    });
  }
}

export function renamePassages(vaultId: string, from: string, to: string) {
  for (const path of annotatedPaths(vaultId)) {
    if (path !== from && !path.startsWith(`${from}/`)) continue;
    const source = passageKey(vaultId, path);
    const target = passageKey(vaultId, to + path.slice(from.length));
    const raw = localStorage.getItem(source);
    if (!raw || source === target) continue;
    const existing = localStorage.getItem(target);
    if (existing)
      throw new Error("The destination already has local annotations.");
    localStorage.setItem(target, raw);
    localStorage.removeItem(source);
    const answers = pending.get(source);
    if (answers) {
      pending.set(target, answers);
      pending.delete(source);
    }
  }
}

export function otherNotes(vaultId: string, current: string) {
  const others = [];
  const unreadable: string[] = [];
  for (const path of annotatedPaths(vaultId)) {
    if (path === current) continue;
    const key = passageKey(vaultId, path);
    try {
      const rows = loadPassages(localStorage.getItem(key));
      others.push({ path, key, rows });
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
