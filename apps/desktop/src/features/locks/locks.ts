import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { showNotice } from "@/components/shell/notice";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { messageOf } from "@/lib/message-of";
import { fileName } from "@/lib/paths";
import { lockAround, samePath } from "../../../shared/locks";

const NONE: readonly string[] = [];
export const lockKey = (vaultId: string) => ["vault", vaultId, "locks"];

const useLockList = (vaultId?: string) =>
  useQuery({
    queryKey: lockKey(vaultId ?? ""),
    queryFn: () => copper.files.locks(vaultId ?? ""),
    enabled: Boolean(vaultId),
    // A damaged list does not mend itself.
    retry: false,
  });

/** The locked files and folders of a Vault. */
export const useLocks = (vaultId?: string): readonly string[] =>
  useLockList(vaultId).data ?? NONE;

/** Why the list can't be read. Copper then changes nothing in the Vault. */
export const useLocksError = (vaultId?: string) => useLockList(vaultId).error;

/** The lock that keeps a file as it is: its own, or the one of a folder. */
export function useLock(vaultId?: string, path?: string): string | undefined {
  const locks = useLocks(vaultId);
  return path ? lockAround(path, locks) : undefined;
}

export async function changeLock(
  client: QueryClient,
  vaultId: string,
  path: string,
  locked: boolean,
): Promise<boolean> {
  try {
    // Text that is still being saved belongs to the note that gets locked.
    if (locked) await flushOpenDocuments(vaultId);
    const locks = await copper.files.setLock(vaultId, path, locked);
    client.setQueryData(lockKey(vaultId), locks);
    showNotice({
      text: locked
        ? `“${fileName(path)}” is locked in Copper. Other programs can still change it.`
        : `“${fileName(path)}” is unlocked.`,
    });
    return true;
  } catch (cause) {
    showNotice({
      text: `Couldn’t ${locked ? "lock" : "unlock"} “${fileName(path)}”: ${messageOf(cause)}`,
    });
    return false;
  }
}

export function useChangeLock(vaultId?: string) {
  const client = useQueryClient();
  return (path: string, locked: boolean) =>
    vaultId
      ? changeLock(client, vaultId, path, locked)
      : Promise.resolve(false);
}

/** What the menus offer for a file or folder: lock it, or take the lock off. */
export function lockChange(
  path: string,
  locks: readonly string[],
  isFolder = false,
): { label: string; path: string; locked: boolean } {
  const lock = lockAround(path, locks);
  if (!lock)
    return { label: isFolder ? "Lock folder" : "Lock", path, locked: true };
  return samePath(lock, path)
    ? {
        label: isFolder ? "Unlock folder" : "Unlock",
        path: lock,
        locked: false,
      }
    : {
        label: `Unlock folder “${fileName(lock)}”`,
        path: lock,
        locked: false,
      };
}
