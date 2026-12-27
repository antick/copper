import { useCallback } from "react";
import { showNotice } from "@/components/shell/notice";
import { useChangeVaultFile, useVaultFile } from "@/features/vault/vault-files";
import { messageOf } from "@/lib/message-of";
import type { HabitData } from "../../../shared/habits";

/** The habits of a Vault, and how to change them. */
export function useHabits(vaultId: string) {
  const query = useVaultFile(vaultId, "habits");
  const save = useChangeVaultFile(vaultId, "habits");
  /** Tells what went wrong. True when the change is saved. */
  const change = useCallback(
    async (edit: (data: HabitData) => HabitData) => {
      try {
        await save(edit);
        return true;
      } catch (cause) {
        showNotice({ text: `Couldn’t save the habits: ${messageOf(cause)}` });
        return false;
      }
    },
    [save],
  );
  return { query, habits: query.data?.habits ?? [], change };
}
export type Habits = ReturnType<typeof useHabits>;
