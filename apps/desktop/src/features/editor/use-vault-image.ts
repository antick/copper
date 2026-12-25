import { useEffect, useState } from "react";
import { loadVaultImage } from "@/features/editor/load-vault-image";
import { subscribeToVaultFs } from "@/lib/copper/events";
import { resolveVaultPath } from "../../../shared/vault-links";

/** Waits for the rest of a file that is still being written. */
const RELOAD_DELAY_MS = 300;

// A page can show many images, so they share one listener.
const watchers = new Set<(paths: readonly string[]) => void>();
let stop: (() => void) | undefined;

function watch(watcher: (paths: readonly string[]) => void) {
  watchers.add(watcher);
  stop ??= subscribeToVaultFs((event) => {
    const paths = "path" in event ? [event.path] : [event.from, event.to];
    for (const notify of watchers) notify(paths);
  });
  return () => {
    watchers.delete(watcher);
    if (watchers.size) return;
    stop?.();
    stop = undefined;
  };
}

/**
 * Shows an image of the Vault, and reads it again when the file changes, goes
 * away or comes back. Without a path nothing is read.
 */
export function useVaultImage(vaultId: string, path: string | undefined) {
  const [image, setImage] = useState<{ key: string; url?: string }>();
  const [version, setVersion] = useState(0);
  const key = `${vaultId}/${path}`;

  useEffect(() => {
    if (path === undefined) return;
    const file = resolveVaultPath("", path);
    let timer: number | undefined;
    const unwatch = watch((paths) => {
      if (!file || !paths.includes(file)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => setVersion((current) => current + 1),
        RELOAD_DELAY_MS,
      );
    });
    return () => {
      window.clearTimeout(timer);
      unwatch();
    };
  }, [path]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new version reads the file again
  useEffect(() => {
    if (path === undefined) return;
    let live = true;
    let loaded: string | undefined;
    loadVaultImage(vaultId, path).then(
      ({ url }) => {
        if (!live) return URL.revokeObjectURL(url);
        loaded = url;
        setImage({ key, url });
      },
      () => live && setImage({ key }),
    );
    return () => {
      live = false;
      if (loaded) URL.revokeObjectURL(loaded);
    };
  }, [vaultId, path, version]);

  // Another image never stands in for this one.
  const current = image?.key === key ? image : undefined;
  return { url: current?.url, failed: Boolean(current && !current.url) };
}
