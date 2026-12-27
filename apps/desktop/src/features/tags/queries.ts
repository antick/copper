import { useQuery } from "@tanstack/react-query";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";

/** Tags of the Vault. They refresh with the note lists. */
export const useTags = (vaultId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: vaultKeys.notes(vaultId ?? "", ":tags"),
    queryFn: () => copper.tags.list(vaultId ?? ""),
    enabled: Boolean(vaultId) && enabled,
  });
