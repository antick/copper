import { useQuery } from "@tanstack/react-query";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";

/** Notes, boards and their links. They refresh with the note lists. */
export function useLinkMap(vaultId: string | undefined) {
  return useQuery({
    queryKey: vaultKeys.notes(vaultId ?? "", ":link-map"),
    queryFn: () => copper.linkMap.load(vaultId ?? ""),
    enabled: Boolean(vaultId),
  });
}
