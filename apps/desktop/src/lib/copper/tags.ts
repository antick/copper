import { copperInvoke } from "@/lib/copper/invoke";
import type { TagCount, TagRename } from "../../../shared/tags";

export const list = (vaultId: string) =>
  copperInvoke<TagCount[]>("list_tags", { vaultId });

/** Renames a tag and the ones below it in every note. */
export const rename = (vaultId: string, from: string, to: string) =>
  copperInvoke<TagRename>("rename_tag", { vaultId, from, to });

export const undoRename = (vaultId: string, token: string) =>
  copperInvoke<TagRename>("undo_tag_rename", { vaultId, token });
