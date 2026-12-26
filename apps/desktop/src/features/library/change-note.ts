import type { QueryClient } from "@tanstack/react-query";
import { withDocumentWriteLock } from "@/features/editor/document-write-lock";
import { fileKeys } from "@/features/editor/file-keys";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { indexSavedFile } from "@/lib/copper/index-saved";

/**
 * Rewrites a note that may be open in an editor. Open editors are flushed
 * and locked first, the latest disk contents are changed, and the save is
 * checked against the revision that was read, so an external change is never
 * discarded.
 */
export async function changeNote(
  queryClient: QueryClient,
  vaultId: string,
  path: string,
  change: (contents: string) => string,
): Promise<string> {
  const [contents] = await withDocumentWriteLock(vaultId, path, async () => {
    await flushOpenDocuments(vaultId);
    const [current, revision] = await copper.files.read(vaultId, path);
    const next = change(current);
    const saved = await copper.files.save(vaultId, path, next, revision.hash);
    const payload: [string, typeof saved] = [next, saved];
    queryClient.setQueryData(fileKeys.detail(vaultId, path), payload);
    return payload;
  });
  await indexSavedFile(vaultId, path);
  await queryClient.invalidateQueries({
    queryKey: ["vault", vaultId, "notes"],
  });
  return contents;
}
