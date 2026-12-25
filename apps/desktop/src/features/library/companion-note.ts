import type { QueryClient } from "@tanstack/react-query";
import { fileKeys } from "@/features/editor/file-keys";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { isArchivedNote } from "../../../shared/vault-links";

/** Sent when a note left Archive, so its open tabs can follow it. */
export const NOTE_RESTORED_EVENT = "copper:note-restored";

export interface NoteRestored {
  vaultId: string;
  from: string;
  to: string;
}

/**
 * The note to write to for a PDF. It is created when the PDF has none, and
 * restored when it is in Archive. Open readers show the same note.
 */
export async function companionNote(
  queryClient: QueryClient,
  vaultId: string,
  pdfPath: string,
): Promise<string> {
  const key = vaultKeys.libraryNote(vaultId, pdfPath);
  const found = await copper.library.findNote(vaultId, pdfPath);
  if (found && !isArchivedNote(found)) {
    queryClient.setQueryData(key, found);
    return found;
  }
  // The archived note can be open with unsaved text.
  if (found) await flushOpenDocuments(vaultId);
  const { notePath, restoredFrom } = await copper.library.createNote(
    vaultId,
    pdfPath,
  );
  queryClient.setQueryData(key, notePath);
  if (restoredFrom) {
    queryClient.removeQueries({
      queryKey: fileKeys.detail(vaultId, restoredFrom),
    });
    window.dispatchEvent(
      new CustomEvent<NoteRestored>(NOTE_RESTORED_EVENT, {
        detail: { vaultId, from: restoredFrom, to: notePath },
      }),
    );
  }
  await queryClient.invalidateQueries({ queryKey: vaultKeys.detail(vaultId) });
  return notePath;
}
