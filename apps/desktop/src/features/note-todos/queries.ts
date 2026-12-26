import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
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

export interface TodoProgress {
  done: number;
  total: number;
}

/** Finished and total to-dos of each note that has any. */
export function useTodoProgress(
  vaultId: string | undefined,
): ReadonlyMap<string, TodoProgress> {
  const { data } = useNoteTodos(vaultId);
  return useMemo(() => {
    const progress = new Map<string, TodoProgress>();
    for (const { path, done } of data ?? []) {
      const note = progress.get(path) ?? { done: 0, total: 0 };
      progress.set(path, {
        done: note.done + (done ? 1 : 0),
        total: note.total + 1,
      });
    }
    return progress;
  }, [data]);
}
