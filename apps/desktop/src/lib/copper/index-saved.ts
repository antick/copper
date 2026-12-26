import { copper } from "@/lib/copper";

/*
 * The files are saved before these run. A busy index must not report that as
 * failed, or people do it twice. The file watcher or the next scan catches up.
 */

export async function indexSavedFile(vaultId: string, path: string) {
  await copper.search.indexFile(vaultId, path).catch(() => undefined);
}

/** After a file moved, or went away when there is no `to`. */
export async function indexMovedFile(
  vaultId: string,
  from: string,
  to?: string,
) {
  try {
    await copper.search.removeIndexed(vaultId, from);
    if (to) await copper.search.indexFile(vaultId, to);
  } catch {
    // See above.
  }
}

/** The filesystem operation has already succeeded. Report a stale index separately. */
export async function rescanAfterMove(vaultId: string) {
  try {
    await copper.search.indexVault(vaultId);
    return "";
  } catch {
    return "Search needs a refresh. Rebuild the index in Settings.";
  }
}
