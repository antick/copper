import type { QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { showNotice } from "@/components/shell/notice";
import { useLocalDay } from "@/features/journal/use-local-day";
import { changeVaultFile, useVaultFile } from "@/features/vault/vault-files";
import { messageOf } from "@/lib/message-of";
import { fileStem } from "@/lib/paths";
import { localDay } from "../../../shared/local-day";
import {
  activeReview,
  addToReview,
  dueNotes,
  type ReviewedNote,
  removeFromReview,
  reviewOf,
} from "../../../shared/note-review";

/** Sidebar entry of the notes in review. */
export const REVIEW_NAV = "review";

export const useReview = (vaultId: string | undefined) =>
  useVaultFile(vaultId, "review");

/** How many notes are due. Undefined while no note is in review. */
export function useDueCount(vaultId: string | undefined): number | undefined {
  const { data } = useReview(vaultId);
  const today = localDay(useLocalDay());
  return useMemo(
    () =>
      data && activeReview(data).length
        ? dueNotes(data, today).length
        : undefined,
    [data, today],
  );
}

/** Puts a note in review, or takes it out, and offers to undo that. */
export async function toggleReview(
  client: QueryClient,
  vaultId: string,
  path: string,
): Promise<void> {
  const name = `“${fileStem(path)}”`;
  try {
    const held: { note?: ReviewedNote } = {};
    await changeVaultFile(client, vaultId, "review", (data) => {
      held.note = reviewOf(data, path);
      return held.note
        ? removeFromReview(data, path)
        : addToReview(data, path, localDay());
    });
    const taken = held.note;
    showNotice({
      text: taken
        ? `${name} is out of review.`
        : `${name} is in review. It comes back tomorrow.`,
      action: {
        label: "Undo",
        run: () =>
          void changeVaultFile(client, vaultId, "review", (data) => {
            if (!taken) return removeFromReview(data, path);
            return reviewOf(data, path)
              ? data
              : { ...data, notes: [...data.notes, taken] };
          }).catch(failed),
      },
    });
  } catch (cause) {
    failed(cause);
  }
}

export const failed = (cause: unknown) =>
  showNotice({ text: `Couldn’t change the review: ${messageOf(cause)}` });
