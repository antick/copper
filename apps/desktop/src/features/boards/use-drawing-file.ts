import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { fileKeys } from "@/features/editor/file-keys";
import { copper } from "@/lib/copper";
import type { FlushDocumentsDetail } from "@/lib/copper/events";
import { DOCUMENT_CONFLICT_CODE } from "../../../shared/document-save";

export const DRAWING_SAVE_DELAY_MS = 600;

export type DrawingSaveState =
  | "saved"
  | "pending"
  | "saving"
  | "conflict"
  | "error";

/**
 * Loads a board or sketch file and saves changes 600 ms after the last edit,
 * checked against the revision that was read. A conflict stops saving until
 * the user reloads the file or keeps the current drawing.
 */
export function useDrawingFile(vaultId: string, path: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: fileKeys.detail(vaultId, path),
    queryFn: () => copper.files.read(vaultId, path),
    // The view owns the contents once loaded; refetching would reset it.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  });
  const hash = useRef<string | undefined>(undefined);
  const pending = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const inFlight = useRef<Promise<void>>(Promise.resolve());
  const blocked = useRef(false);
  const [state, setState] = useState<DrawingSaveState>("saved");
  const [error, setError] = useState<string | null>(null);
  // Bumped when the file is reloaded so the view starts over from disk.
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    if (query.data && hash.current === undefined) {
      hash.current = query.data[1].hash;
    }
  }, [query.data]);

  const write = useCallback(
    (overwrite = false): Promise<void> => {
      const contents = pending.current;
      if (contents === null || (blocked.current && !overwrite)) {
        return inFlight.current;
      }
      pending.current = null;
      setState("saving");
      const run = inFlight.current.then(async () => {
        try {
          const revision = await copper.files.save(
            vaultId,
            path,
            contents,
            overwrite ? undefined : hash.current,
          );
          hash.current = revision.hash;
          blocked.current = false;
          queryClient.setQueryData(fileKeys.detail(vaultId, path), [
            contents,
            revision,
          ]);
          setError(null);
          setState(pending.current === null ? "saved" : "pending");
        } catch (cause) {
          // Keep the unsaved contents so nothing is lost.
          pending.current ??= contents;
          if ((cause as { code?: string }).code === DOCUMENT_CONFLICT_CODE) {
            blocked.current = true;
            setState("conflict");
          } else {
            setState("error");
            setError(cause instanceof Error ? cause.message : String(cause));
          }
        }
      });
      inFlight.current = run;
      return run;
    },
    [path, queryClient, vaultId],
  );

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    return write();
  }, [write]);

  /** Records new contents and schedules a save. */
  const change = useCallback(
    (contents: string) => {
      pending.current = contents;
      if (blocked.current) return;
      setState("pending");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(
        () => void write(),
        DRAWING_SAVE_DELAY_MS,
      );
    },
    [write],
  );

  /** After a conflict: overwrite the file with the current drawing. */
  const keepMine = useCallback(() => write(true), [write]);

  /** After a conflict: drop the current drawing and load the file again. */
  const reload = useCallback(async () => {
    window.clearTimeout(timer.current);
    pending.current = null;
    blocked.current = false;
    hash.current = undefined;
    setState("saved");
    await query.refetch();
    setGeneration((value) => value + 1);
  }, [query]);

  useEffect(() => {
    const flushAll = (event: Event) => {
      const detail = (event as CustomEvent<FlushDocumentsDetail>).detail;
      if (detail.vaultId !== undefined && detail.vaultId !== vaultId) return;
      detail.enqueue(flush());
    };
    window.addEventListener("copper:flush-documents", flushAll);
    return () => {
      window.removeEventListener("copper:flush-documents", flushAll);
      // Closing the view saves what is left.
      void flush();
    };
  }, [flush, vaultId]);

  return {
    contents: query.data?.[0],
    loadError: query.error,
    loading: query.isPending,
    generation,
    state,
    error,
    change,
    flush,
    keepMine,
    reload,
  };
}
