import type { Excalidraw } from "@excalidraw/excalidraw";
import { useEffect, useMemo, useRef, useState } from "react";
import { copper } from "@/lib/copper";

type Props = Parameters<typeof Excalidraw>[0];
type Api = Parameters<NonNullable<Props["excalidrawAPI"]>>[0];
type Items = Parameters<NonNullable<Props["onLibraryChange"]>>[0];

/** Every open sketch, because each one holds its own copy of the library. */
const open = new Set<Api>();
/** Sketches that are taking over a change made in another one. */
const following = new Set<Api>();

/** The library that every open sketch has. */
let shared = "";
const signOf = (items: Items) =>
  JSON.stringify(items.map(({ id, status, name }) => [id, status, name]));

/**
 * Loads the shape library into a sketch and stores its changes. Excalidraw
 * forgets the library when a sketch closes.
 */
export function useSketchLibrary() {
  const [error, setError] = useState<string | null>(null);
  const api = useRef<Api | null>(null);
  const loaded = useRef(false);
  const libraryItems = useMemo(
    () =>
      copper.sketchLibrary.load().then(
        (items) => {
          loaded.current = true;
          shared = signOf(items as Items);
          return items as Items;
        },
        (cause: unknown): Items => {
          // Nothing is stored after this, so the saved shapes stay as they are.
          setError(`Couldn’t load your saved shapes: ${message(cause)}`);
          return [];
        },
      ),
    [],
  );
  useEffect(
    () => () => {
      if (api.current) open.delete(api.current);
    },
    [],
  );

  return {
    error,
    libraryItems,
    excalidrawAPI: (next: Api) => {
      api.current = next;
      open.add(next);
    },
    onLibraryChange: (items: Items) => {
      const own = api.current;
      if (!loaded.current || !own || following.has(own)) return;
      // Sketches hear of their own updates later, and would answer each other
      // without end.
      const sign = signOf(items);
      if (sign === shared) return;
      shared = sign;
      for (const other of open) {
        if (other === own) continue;
        following.add(other);
        void other
          .updateLibrary({ libraryItems: items })
          .finally(() => following.delete(other));
      }
      copper.sketchLibrary.save(items).then(
        () => setError(null),
        (cause: unknown) =>
          setError(`Couldn’t save your shapes: ${message(cause)}`),
      );
    },
  };
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
