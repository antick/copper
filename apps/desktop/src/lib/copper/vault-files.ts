import { copperInvoke } from "@/lib/copper/invoke";
import type { HabitData } from "../../../shared/habits";
import type { ReviewData } from "../../../shared/note-review";
import { vaultFileText } from "../../../shared/vault-file";

/** Copper’s own files in a Vault that other computers can change too. */
export interface VaultFiles {
  review: ReviewData;
  habits: HabitData;
}
export type VaultFileName = keyof VaultFiles;

export const read = <Name extends VaultFileName>(vaultId: string, name: Name) =>
  copperInvoke<{ data: VaultFiles[Name] | null; revision: string }>(
    `load_${name}`,
    { vaultId },
  );

/** Fails when the file is not at this revision anymore. */
export const write = <Name extends VaultFileName>(
  vaultId: string,
  name: Name,
  data: VaultFiles[Name],
  revision: string,
) =>
  copperInvoke<string>(`save_${name}`, {
    vaultId,
    raw: vaultFileText(data),
    revision,
  });
