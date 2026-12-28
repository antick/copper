import { type QueryClient, useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { queryClient } from "@/app/query-client";
import { showNotice } from "@/components/shell/notice";
import { companionNote } from "@/features/library/companion-note";
import { savedPage } from "@/features/library/pdf-last-page";
import {
  forgetReadingPlace,
  keepReadingPlace,
  readingPlace,
  saveReadingPlace,
  showFromStart,
} from "@/features/library/reading-place";
import { updateNoteProperties } from "@/features/note-views/queries";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";
import { readingMinutes } from "../../../shared/count-words";
import {
  READING_PROPERTY,
  type ReadingItem,
  type ReadingState,
} from "../../../shared/reading-list";
import { isArchivedNote } from "../../../shared/vault-links";

export const READING_NAV = "reading-list";

// The colon keeps the key apart from a folder with this name.
const readingKey = (vaultId: string) => vaultKeys.notes(vaultId, ":reading");

/** PDFs and clipped pages. They refresh with the note lists. */
export const useReadingItems = (vaultId: string | undefined) =>
  useQuery({
    queryKey: readingKey(vaultId ?? ""),
    queryFn: () => copper.library.reading(vaultId ?? ""),
    enabled: Boolean(vaultId),
  });

/** How far the user got, from 0 to 1, and the page of a PDF. */
export function readingProgress(
  vaultId: string,
  { kind, path, pages }: Pick<ReadingItem, "kind" | "path" | "pages">,
): { part: number; page?: number } {
  if (kind === "page") return { part: readingPlace(vaultId, path)?.part ?? 0 };
  const page = savedPage(vaultId, path) ?? 1;
  return { part: pages ? Math.min(1, page / pages) : 0, page };
}

/** What stands below the title in the list. */
export function readingFacts(vaultId: string, item: ReadingItem): string {
  const { part, page } = readingProgress(vaultId, item);
  const count = (pages: number) => `${pages} ${pages === 1 ? "page" : "pages"}`;
  if (item.kind === "pdf")
    return [
      "PDF",
      item.state === "reading"
        ? `p. ${page}${item.pages ? ` of ${item.pages}` : ""}`
        : item.pages
          ? count(item.pages)
          : "",
    ]
      .filter(Boolean)
      .join(" · ");
  const words = item.words ?? 0;
  return [
    item.site,
    words
      ? item.state === "reading"
        ? `${readingMinutes(words * (1 - part))} min left`
        : `${readingMinutes(words)} min`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Newest first, with what was read last at the top. */
export const byLastRead = (vaultId: string, items: readonly ReadingItem[]) =>
  items
    .map((item) => ({
      item,
      when: readingPlace(vaultId, item.path)?.when ?? 0,
    }))
    .sort((a, b) => b.when - a.when || b.item.mtimeNs - a.item.mtimeNs)
    .map(({ item }) => item);

/** Writes the state in the note. A PDF without a note gets one. */
export async function setReadingState(
  client: QueryClient,
  vaultId: string,
  item: { path: string; note?: string },
  state: ReadingState | null,
) {
  const note = item.note ?? (await companionNote(client, vaultId, item.path));
  await updateNoteProperties(client, vaultId, note, {
    [READING_PROPERTY]: state ?? undefined,
  });
}

const SAID: Record<ReadingState, string> = {
  unread: "Marked as unread.",
  reading: "Marked as reading.",
  done: "Marked as done.",
};

/** The same with a message that can take it back. */
export async function changeReadingState(
  client: QueryClient,
  vaultId: string,
  item: Pick<ReadingItem, "path"> & Partial<ReadingItem>,
  state: ReadingState | null,
) {
  const before = item.state ?? null;
  const place = readingPlace(vaultId, item.path);
  let takeBack = () => {};
  try {
    await setReadingState(client, vaultId, item, state);
    // A page that starts again would else open in the middle.
    if (state === "unread" && before) {
      forgetReadingPlace(vaultId, item.path);
      saveReadingPlace(vaultId, item.path, { part: 0, line: 1 });
      takeBack = showFromStart(vaultId, item.path);
    }
    showNotice({
      text: !state
        ? "Removed from the reading list."
        : before
          ? SAID[state]
          : "Added to the reading list.",
      action: {
        label: "Undo",
        run: () =>
          void setReadingState(client, vaultId, item, before).then(
            () => {
              if (place) saveReadingPlace(vaultId, item.path, place);
              takeBack();
            },
            (cause: unknown) => showNotice({ text: messageOf(cause) }),
          ),
      },
    });
  } catch (cause) {
    showNotice({
      text: `Couldn’t change the reading list: ${messageOf(cause)}`,
    });
  }
}

export interface ReadingAction {
  label: string;
  state: ReadingState | null;
}

/** What can be done with an item, by where it is now. */
export const readingActions = (state: ReadingState | null): ReadingAction[] =>
  state
    ? [
        ...(state === "done"
          ? []
          : [{ label: "Mark as done", state: "done" } as const]),
        ...(state === "unread"
          ? []
          : [{ label: "Mark as unread", state: "unread" } as const]),
        { label: "Remove from reading list", state: null },
      ]
    : [{ label: "Add to reading list", state: "unread" }];

/** Entries for the menu of a PDF, its note or a clipped page. */
export function readingMenuItems(vaultId: string, path: string) {
  if (isArchivedNote(path)) return [];
  const known = queryClient
    .getQueryData<ReadingItem[]>(readingKey(vaultId))
    ?.find((item) => item.path === path || item.note === path);
  if (!known && !/\.pdf$/i.test(path)) return [];
  const item = known ?? { path };
  return readingActions(known?.state ?? null).map(({ label, state }) => ({
    label,
    run: () =>
      void changeReadingState(
        queryClient,
        vaultId,
        item,
        // Someone who read half of it already goes on there.
        !known?.state && (savedPage(vaultId, item.path) ?? 1) > 1
          ? "reading"
          : state,
      ),
  }));
}

/**
 * Runs while an item is open: an unread one is now being read, and the place
 * in a clipped page is kept.
 */
export function useReadingItem(vaultId: string | undefined, path?: string) {
  const { data } = useReadingItems(vaultId);
  const item = path ? data?.find((one) => one.path === path) : undefined;
  const { note, kind, state } = item ?? {};
  /** The item that was opened. Its state can change while it stays open. */
  const opened = useRef<string>(undefined);
  useEffect(() => {
    // Another file came in between, so the item is opened again later.
    if (opened.current !== path) opened.current = undefined;
    if (!vaultId || !path || !note || !state || opened.current === path) return;
    opened.current = path;
    saveReadingPlace(vaultId, path, {});
    if (state === "unread")
      // A note that can't be changed can still be read.
      void setReadingState(
        queryClient,
        vaultId,
        { path, note },
        "reading",
      ).catch(() => undefined);
  }, [vaultId, path, note, state]);
  const keeps = kind === "page" && (state === "reading" || state === "unread");
  useEffect(() => {
    if (vaultId && path && keeps) return keepReadingPlace(vaultId, path);
  }, [vaultId, path, keeps]);
}

export function ReadingKeeper({
  vaultId,
  path,
}: {
  vaultId: string;
  path: string;
}) {
  useReadingItem(vaultId, path);
  return null;
}
