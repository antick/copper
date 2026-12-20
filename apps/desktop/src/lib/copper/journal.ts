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
}

export interface UpdateJournalEntryInput {
  body?: string;
  pinned?: boolean;
  expectedHash?: string;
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

export function createEntry(
  vaultId: string,
  body: string,
): Promise<JournalEntry> {
  return copperInvoke<JournalEntry>("create_journal_entry", { vaultId, body });
}

export function updateEntry(
  vaultId: string,
  id: string,
  input: UpdateJournalEntryInput,
): Promise<JournalEntry> {
  return copperInvoke<JournalEntry>("update_journal_entry", {
    vaultId,
    id,
    ...input,
  });
}

export function archiveEntry(
  vaultId: string,
  id: string,
): Promise<JournalEntry> {
  return copperInvoke<JournalEntry>("archive_journal_entry", { vaultId, id });
}

export function restoreEntry(
  vaultId: string,
  id: string,
): Promise<JournalEntry> {
  return copperInvoke<JournalEntry>("restore_journal_entry", { vaultId, id });
}

export function deleteEntry(vaultId: string, id: string): Promise<null> {
  return copperInvoke<null>("delete_journal_entry", { vaultId, id });
}
