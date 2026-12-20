import { copperInvoke } from "@/lib/copper/invoke";

export interface JournalEntry {
  id: string;
  path: string;
  body: string;
  created: string;
  updated: string;
  pinned: boolean;
  archived: boolean;
  tags: string[];
  openTasks: number;
  doneTasks: number;
  /** Disk hash of the entry file; pass back as `expectedHash` on update. */
  hash: string;
  /** The file was saved but the derived index needs a retry. */
  indexPending?: boolean;
}

export interface UpdateJournalEntryInput {
  body?: string;
  pinned?: boolean;
  expectedHash: string;
}

export function listEntries(
  vaultId: string,
  options: { includeArchived?: boolean } = {},
): Promise<JournalEntry[]> {
  return copperInvoke<JournalEntry[]>("list_journal_entries", {
    vaultId,
    ...options,
  });
}

export interface JournalProblem {
  path: string;
  reason: string;
}

/** Files in Journal storage that could not be read as entries. */
export function listProblems(vaultId: string): Promise<JournalProblem[]> {
  return copperInvoke<JournalProblem[]>("list_journal_problems", { vaultId });
}

export function createEntry(
  vaultId: string,
  body: string,
): Promise<JournalEntry> {
  return copperInvoke<JournalEntry>("create_journal_entry", { vaultId, body });
}

/** Entry actions name the exact entry file, as listed. */
export function updateEntry(
  vaultId: string,
  path: string,
  input: UpdateJournalEntryInput,
): Promise<JournalEntry> {
  return copperInvoke<JournalEntry>("update_journal_entry", {
    vaultId,
    path,
    ...input,
  });
}

export function archiveEntry(
  vaultId: string,
  path: string,
  input: { expectedHash?: string } = {},
): Promise<JournalEntry> {
  return copperInvoke<JournalEntry>("archive_journal_entry", {
    vaultId,
    path,
    ...input,
  });
}

export function restoreEntry(
  vaultId: string,
  path: string,
): Promise<JournalEntry> {
  return copperInvoke<JournalEntry>("restore_journal_entry", { vaultId, path });
}

export function deleteEntry(
  vaultId: string,
  path: string,
): Promise<{ indexPending: true } | null> {
  return copperInvoke<{ indexPending: true } | null>("delete_journal_entry", {
    vaultId,
    path,
  });
}
