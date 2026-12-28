import {
  DOCUMENT_DRAFT_PREFIX,
  DOCUMENT_SAVE_STATE_EVENT,
} from "../../../shared/document-save";

export interface DocumentDraft {
  contents: string;
  baseHash: string;
}
const drafts = new Map<string, DocumentDraft>();

/**
 * All windows share one store, so a stored draft names its window. The main
 * window and the window of a note come back under the same name.
 */
function ownName(): string | undefined {
  const { run, note } = window.copperDesktop ?? { run: undefined };
  // Without the desktop app there are no other windows.
  return (
    run &&
    `${run} ${note ? JSON.stringify([note.vaultId, note.path, note.float]) : "main"}`
  );
}
/** Whether an open window still works on a draft and will save it. */
function isElsewhere(owner: unknown): boolean {
  const own = ownName();
  return (
    typeof owner === "string" &&
    own !== undefined &&
    owner !== own &&
    // A draft from an earlier start has no window anymore.
    owner.split(" ")[0] === own.split(" ")[0]
  );
}
function stored(key: string) {
  const raw = localStorage.getItem(key);
  return raw ? JSON.parse(raw) : undefined;
}
const store = (key: string, { contents, baseHash }: DocumentDraft) =>
  localStorage.setItem(
    key,
    JSON.stringify({ contents, baseHash, owner: ownName() }),
  );

// A window that closes leaves its drafts to the others.
window.addEventListener("pagehide", () => {
  for (const [key, draft] of drafts)
    try {
      if (!isElsewhere(stored(key)?.owner))
        localStorage.setItem(key, JSON.stringify(draft));
    } catch {
      // The draft stays under the name of this window until the next start.
    }
});

// Renderer-lifetime tombstones hide persisted drafts after a failed removal.
const clearedStorageDrafts = new Set<string>();
export const documentDraftKey = (vaultId: string, path: string) =>
  `${DOCUMENT_DRAFT_PREFIX}${JSON.stringify([vaultId, path])}`;

export function readDocumentDraft(key: string): DocumentDraft | undefined {
  if (drafts.has(key)) return drafts.get(key);
  if (clearedStorageDrafts.has(key)) return undefined;
  try {
    const { contents, baseHash, owner } = stored(key) ?? {};
    if (
      typeof contents === "string" &&
      typeof baseHash === "string" &&
      !isElsewhere(owner)
    ) {
      const draft = { contents, baseHash };
      drafts.set(key, draft);
      // From now on, no other window takes it.
      if (owner !== ownName()) store(key, draft);
      return draft;
    }
  } catch {
    /* A damaged recovery entry must not stop opening the note. */
  }
  return undefined;
}

export function keepDocumentDraft(key: string, draft: DocumentDraft) {
  const added = !readDocumentDraft(key);
  drafts.set(key, draft);
  if (added) window.dispatchEvent(new Event(DOCUMENT_SAVE_STATE_EVENT));
  try {
    store(key, draft);
    clearedStorageDrafts.delete(key);
    return true;
  } catch {
    return false;
  }
}

export function clearDocumentDraft(key: string, savedContents?: string) {
  if (
    savedContents !== undefined &&
    readDocumentDraft(key)?.contents !== savedContents
  )
    return;
  drafts.delete(key);
  try {
    if (!hasDraftElsewhere(key)) localStorage.removeItem(key);
    clearedStorageDrafts.delete(key);
  } catch {
    clearedStorageDrafts.add(key);
    try {
      localStorage.setItem(key, JSON.stringify(null));
    } catch {
      // The session marker still hides stale bytes when all storage is blocked.
    }
  }
  window.dispatchEvent(new Event(DOCUMENT_SAVE_STATE_EVENT));
}

function hasDraftElsewhere(key: string): boolean {
  let owner: unknown;
  try {
    owner = stored(key)?.owner;
  } catch {
    // Nothing can be saved from a damaged entry.
  }
  return isElsewhere(owner);
}

const storedKeys = () =>
  Array.from({ length: localStorage.length }, (_, at) =>
    localStorage.key(at),
  ).filter((key): key is string => !!key?.startsWith(DOCUMENT_DRAFT_PREFIX));

/** Whether another window has text of this Vault that is not saved yet. */
export function hasDraftsElsewhere(vaultId?: string): boolean {
  try {
    return storedKeys().some((key) => {
      const [owner] = JSON.parse(key.slice(DOCUMENT_DRAFT_PREFIX.length));
      return (
        (vaultId === undefined || owner === vaultId) && hasDraftElsewhere(key)
      );
    });
  } catch {
    return false;
  }
}

export function onDraftChange(listener: () => void) {
  window.addEventListener(DOCUMENT_SAVE_STATE_EVENT, listener);
  return () => window.removeEventListener(DOCUMENT_SAVE_STATE_EVENT, listener);
}

export const hasDocumentDraft = (vaultId: string, path: string) =>
  readDocumentDraft(documentDraftKey(vaultId, path)) !== undefined;

export function hasDocumentDrafts(vaultId?: string) {
  return documentDraftTargets(vaultId).length > 0;
}

export function documentDraftTargets(requestedVaultId?: string) {
  const keys = new Set(drafts.keys());
  try {
    for (const key of storedKeys()) keys.add(key);
  } catch {
    /* In-memory drafts remain available when storage is disabled. */
  }
  return [...keys].flatMap((key) => {
    try {
      const [vaultId, path] = JSON.parse(
        key.slice(DOCUMENT_DRAFT_PREFIX.length),
      );
      return typeof vaultId === "string" &&
        typeof path === "string" &&
        (requestedVaultId === undefined || vaultId === requestedVaultId) &&
        readDocumentDraft(key)
        ? [{ vaultId, path, key }]
        : [];
    } catch {
      return [];
    }
  });
}
