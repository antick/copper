import { useQuery } from "@tanstack/react-query";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";

/** Sidebar entry of the to-dos view. */
export const TODOS_NAV = "todos";

// The colon keeps the key apart from a folder with this name.
/** The to-dos of all notes. They refresh with the note lists. */
export function useNoteTodos(vaultId: string | undefined) {
  return useQuery({
    queryKey: vaultKeys.notes(vaultId ?? "", ":todos"),
    queryFn: () => copper.noteTodos.list(vaultId ?? ""),
    enabled: Boolean(vaultId),
  });
}
