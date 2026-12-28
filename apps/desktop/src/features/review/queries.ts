import type { QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { showNotice } from "@/components/shell/notice";
import { useLocalDay } from "@/features/journal/use-local-day";
import { useNoteRecords } from "@/features/note-views/queries";
import { useNoteList } from "@/features/search/queries";
import { useSettings } from "@/features/settings/settings-provider";
import { changeVaultFile, useVaultFile } from "@/features/vault/vault-files";
import { isHiddenPath } from "@/lib/copper/attachment-folder";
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

/** Without the notes in hidden folders. They keep their schedule. */
export function useShownReview(vaultId: string | undefined) {
  const query = useReview(vaultId);
  const { hiddenFolders } = useSettings();
  const data = useMemo(
    () =>
      query.data && {
        ...query.data,
        notes: query.data.notes.filter(
          ({ path }) => !isHiddenPath(path, hiddenFolders ?? []),
        ),
      },
    [query.data, hiddenFolders],
  );
  return { ...query, data };
}

/** All notes with their titles. The note list only knows those of the newest. */
export function useTitledNotes(vaultId: string) {
  const { data: notes } = useNoteList(vaultId, "all", "");
  const { data: records, isFetched } = useNoteRecords(vaultId);
  const titled = useMemo(() => {
    const titles = new Map(records?.map(({ path, title }) => [path, title]));
    return notes.map((note) => ({
      ...note,
      title: titles.get(note.path) || note.title,
    }));
  }, [notes, records]);
  return { notes: titled, loaded: isFetched };
}

/** How many notes are due. Undefined while no note is in review. */
export function useDueCount(vaultId: string | undefined): number | undefined {
  const { data } = useShownReview(vaultId);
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
  title = fileStem(path),
): Promise<void> {
  const name = `“${title}”`;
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
