import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearDocumentDraft,
  documentDraftKey,
  keepDocumentDraft,
  readDocumentDraft,
} from "@/features/editor/document-drafts";
import {
  convertToUtf8,
  readAs,
  readKeepingEncoding,
} from "@/features/editor/file-encoding";
import { fileKeys } from "@/features/editor/file-keys";
import { copper } from "@/lib/copper";
import type { FlushDocumentsDetail } from "@/lib/copper/events";
import type { DiskRevision } from "@/lib/copper/files";
import { DOCUMENT_CONFLICT_CODE } from "../../../shared/document-save";
import type { TextEncodingId } from "../../../shared/text-encoding";

export const DRAWING_SAVE_DELAY_MS = 600;

export type DrawingSaveState =
  | "saved"
  | "pending"
  | "saving"
  | "conflict"
  | "error";

interface Loaded {
  contents: string;
  /** Changes when the view must start over from new contents. */
  generation: number;
}

/**
 * Loads a board or sketch file and saves changes 600 ms after the last edit,
 * checked against the revision that was read. Unsaved contents live in the
 * same draft store as notes, so closing the view, a failed save or a restart
 * never loses them, and renames wait until they are saved. A conflict stops
 * saving until the user reloads the file or keeps the current drawing. When
 * the file changes elsewhere and nothing is unsaved, the view reloads.
 */
export function useDrawingFile(vaultId: string, path: string) {
  const queryClient = useQueryClient();
  const key = documentDraftKey(vaultId, path);
  const query = useQuery({
    queryKey: fileKeys.detail(vaultId, path),
    queryFn: () => readKeepingEncoding(queryClient, vaultId, path),
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const hash = useRef<string | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);
  const inFlight = useRef<Promise<void>>(Promise.resolve());
  const saving = useRef(false);
  const blocked = useRef(false);
  const held = useRef(false);
  const mounted = useRef(true);
  const [state, setState] = useState<DrawingSaveState>("saved");
  const [error, setError] = useState<string | null>(null);

  const write = useCallback(
    (overwrite = false): Promise<void> => {
      const run = inFlight.current.then(async () => {
        const draft = readDocumentDraft(key);
        if (!draft || (blocked.current && !overwrite)) return;
        saving.current = true;
        if (mounted.current) setState("saving");
        try {
          const revision = await copper.files.save(
            vaultId,
            path,
            draft.contents,
            overwrite ? undefined : draft.baseHash,
          );
          hash.current = revision.hash;
          blocked.current = false;
          clearDocumentDraft(key, draft.contents);
          const newer = readDocumentDraft(key);
          if (newer)
            keepDocumentDraft(key, { ...newer, baseHash: revision.hash });
          // A read that started before this save must not replace it.
          await queryClient.cancelQueries({
            queryKey: fileKeys.detail(vaultId, path),
          });
          queryClient.setQueryData(fileKeys.detail(vaultId, path), [
            draft.contents,
            revision,
          ]);
          if (!mounted.current) return;
          setError(null);
          setState(newer ? "pending" : "saved");
        } catch (cause) {
          // The draft keeps the unsaved contents.
          const conflict =
            (cause as { code?: string }).code === DOCUMENT_CONFLICT_CODE;
          if (conflict) blocked.current = true;
          if (!mounted.current) return;
          // Keeping the drawing can fail too, and then the choice stays open.
          setState(blocked.current ? "conflict" : "error");
          setError(
            conflict
              ? null
              : cause instanceof Error
                ? cause.message
                : String(cause),
          );
        }
      });
      const settled = run.finally(() => {
        saving.current = false;
      });
      inFlight.current = settled;
      return settled;
    },
    [key, path, queryClient, vaultId],
  );

  const schedule = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => void write(),
      DRAWING_SAVE_DELAY_MS,
    );
  }, [write]);

  // First load, or a change on disk while nothing here is unsaved.
  const disk = query.data;
  const settled = !query.isFetching;
  const failed = query.isError;
  const adopt = useCallback(() => {
    if (!disk || !settled) return;
    const [contents, revision] = disk;
    const draft = readDocumentDraft(key);
    if (hash.current === undefined) {
      // Older cached contents must not hide that the file can't be read.
      if (failed) return;
      hash.current = revision.hash;
      setLoaded({ contents: draft?.contents ?? contents, generation: 0 });
      if (!draft) return;
      if (draft.baseHash === revision.hash) {
        setState("pending");
        schedule();
      } else {
        blocked.current = true;
        setState("conflict");
      }
      return;
    }
    if (revision.hash === hash.current || draft || saving.current) return;
    if (held.current) return;
    hash.current = revision.hash;
    setLoaded((current) => ({
      contents,
      generation: (current?.generation ?? 0) + 1,
    }));
  }, [disk, settled, failed, key, schedule]);
  const adoptRef = useRef(adopt);
  adoptRef.current = adopt;
  useEffect(adopt, [adopt]);

  /**
   * Says that an edit is on its way to `change`, so a change on disk becomes
   * a conflict instead of replacing it. `release` ends that without an edit.
   */
  const hold = useCallback(() => {
    held.current = true;
  }, []);
  const release = useCallback(() => {
    if (!held.current) return;
    held.current = false;
    adoptRef.current();
  }, []);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    return write();
  }, [write]);

  /** Records new contents and schedules a save. */
  const change = useCallback(
    (contents: string) => {
      held.current = false;
      keepDocumentDraft(key, {
        contents,
        baseHash: readDocumentDraft(key)?.baseHash ?? hash.current ?? "",
      });
      if (blocked.current) return;
      if (mounted.current) setState("pending");
      schedule();
    },
    [key, schedule],
  );

  /** After a conflict: overwrite the file with the current drawing. */
  const keepMine = useCallback(() => write(true), [write]);

  /** After a conflict: drop the current drawing and load the file again. */
  const reload = useCallback(async () => {
    window.clearTimeout(timer.current);
    // Read first, so a failed read doesn't discard the drawing.
    const [contents, revision] = await copper.files.read(vaultId, path);
    clearDocumentDraft(key);
    blocked.current = false;
    hash.current = revision.hash;
    queryClient.setQueryData(fileKeys.detail(vaultId, path), [
      contents,
      revision,
    ]);
    setError(null);
    setState("saved");
    setLoaded((current) => ({
      contents,
      generation: (current?.generation ?? 0) + 1,
    }));
  }, [key, path, queryClient, vaultId]);

  /** Shows what was read again, although nothing changed on disk. */
  const show = useCallback(([contents, revision]: [string, DiskRevision]) => {
    hash.current = revision.hash;
    setLoaded((current) => ({
      contents,
      generation: (current?.generation ?? 0) + 1,
    }));
  }, []);

  useEffect(() => {
    mounted.current = true;
    const flushAll = (event: Event) => {
      const detail = (event as CustomEvent<FlushDocumentsDetail>).detail;
      if (detail.vaultId !== undefined && detail.vaultId !== vaultId) return;
      // A draft that stays behind makes flushOpenDocuments fail.
      detail.enqueue(flush());
    };
    window.addEventListener("copper:flush-documents", flushAll);
    return () => {
      window.removeEventListener("copper:flush-documents", flushAll);
      mounted.current = false;
      // Closing the view saves what is left.
      void flush();
    };
  }, [flush, vaultId]);

  return {
    contents: loaded?.contents,
    /** Unsaved contents of a file that can't be opened any more. */
    orphan: !loaded && failed ? readDocumentDraft(key)?.contents : undefined,
    discardOrphan: () => {
      clearDocumentDraft(key);
      void query.refetch();
    },
    loadError: loaded ? null : query.error,
    loading: !loaded && !query.isError,
    generation: loaded?.generation ?? 0,
    /** Set when the file is not UTF-8. Changes to it can't be saved. */
    encoding: query.data?.[1].encoding,
    readAs: async (encoding: TextEncodingId) =>
      show(await readAs(queryClient, vaultId, path, encoding)),
    convertToUtf8: async () => {
      const done = await convertToUtf8(queryClient, vaultId, path);
      if (done) show(done);
    },
    state,
    error,
    change,
    hold,
    release,
    flush,
    keepMine,
    reload: () =>
      reload().catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : String(cause)),
      ),
  };
}
