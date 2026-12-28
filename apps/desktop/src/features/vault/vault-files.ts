import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { copper } from "@/lib/copper";
import type { VaultFileName, VaultFiles } from "@/lib/copper/vault-files";
import { NO_HABITS } from "../../../shared/habits";
import { NO_REVIEW } from "../../../shared/note-review";
import { VAULT_FILE_CHANGED } from "../../../shared/vault-file";

const EMPTY: VaultFiles = { review: NO_REVIEW, habits: NO_HABITS };
const TRIES = 4;
export const vaultFileKey = (vaultId: string, name: VaultFileName) =>
  ["vault", vaultId, name] as const;

/** The data of a file, read again when the window gets the focus. */
export function useVaultFile<Name extends VaultFileName>(
  vaultId: string | undefined,
  name: Name,
) {
  const query = useQuery({
    queryKey: vaultFileKey(vaultId ?? "", name),
    queryFn: async () =>
      (await copper.vaultFiles.read(vaultId ?? "", name)).data ?? EMPTY[name],
    enabled: Boolean(vaultId),
    staleTime: 0,
  });
  const { refetch } = query;
  useEffect(() => {
    if (!vaultId) return;
    // Another computer can change the file, and nothing tells about it.
    const look = () => void refetch({ cancelRefetch: false });
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [vaultId, refetch]);
  return query;
}

/** Changes of one file wait for each other, so quick clicks stay in order. */
const waiting = new Map<string, Promise<unknown>>();

/**
 * Changes what is on disk now, and not what this window saw last. When another
 * program was faster, the change is made again on top of its file.
 */
export function changeVaultFile<Name extends VaultFileName>(
  client: QueryClient,
  vaultId: string,
  name: Name,
  change: (data: VaultFiles[Name]) => VaultFiles[Name],
): Promise<VaultFiles[Name]> {
  const queryKey = vaultFileKey(vaultId, name);
  async function run() {
    for (let left = TRIES; ; left -= 1) {
      const { data, revision } = await copper.vaultFiles.read(vaultId, name);
      const before = data ?? EMPTY[name];
      const next = change(before);
      try {
        if (next !== before)
          await copper.vaultFiles.write(vaultId, name, next, revision);
      } catch (cause) {
        if (
          left > 1 &&
          (cause as { code?: string }).code === VAULT_FILE_CHANGED
        )
          continue;
        throw cause;
      }
      // A read that started before would bring back the old data.
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, next);
      return next;
    }
  }
  const key = queryKey.join();
  const result = (waiting.get(key) ?? Promise.resolve())
    .catch(() => undefined)
    .then(run);
  waiting.set(key, result);
  return result;
}

export function useChangeVaultFile<Name extends VaultFileName>(
  vaultId: string,
  name: Name,
) {
  const client = useQueryClient();
  return useCallback(
    (change: (data: VaultFiles[Name]) => VaultFiles[Name]) =>
      changeVaultFile(client, vaultId, name, change),
    [client, vaultId, name],
  );
}
