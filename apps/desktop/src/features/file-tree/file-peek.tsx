import { useQueryClient } from "@tanstack/react-query";
import { type RefObject, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { previewDom } from "@/features/editor/extensions/link-previews";
import { useVaultImage } from "@/features/editor/use-vault-image";
import { fileName } from "@/lib/paths";
import { kindOfName } from "../../../shared/file-kinds";
import "./file-peek.css";

const WAIT_MS = 700;
const WIDTH = 340;

/** Shows the start of a file while the pointer rests on its row in the tree. */
export function FilePeek({
  vaultId,
  tree,
}: {
  vaultId: string;
  tree: RefObject<HTMLElement | null>;
}) {
  const [shown, setShown] = useState<{ path: string; row: DOMRect }>();
  useEffect(() => {
    const host = tree.current;
    if (!host) return;
    let timer: number | undefined;
    let at: Element | null = null;
    const hide = () => {
      window.clearTimeout(timer);
      at = null;
      setShown(undefined);
    };
    const over = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.buttons) return hide();
      const row = (event.target as Element).closest("[data-file]");
      if (row === at) return;
      hide();
      at = row;
      const path = row?.getAttribute("data-file");
      if (!row || !path) return;
      timer = window.setTimeout(
        () => setShown({ path, row: row.getBoundingClientRect() }),
        WAIT_MS,
      );
    };
    const events = ["pointerleave", "pointerdown", "scroll", "keydown"];
    host.addEventListener("pointerover", over);
    for (const name of events) host.addEventListener(name, hide);
    return () => {
      hide();
      host.removeEventListener("pointerover", over);
      for (const name of events) host.removeEventListener(name, hide);
    };
  }, [tree]);
  if (!shown) return null;
  const kind = kindOfName(shown.path);
  const { row } = shown;
  return createPortal(
    <div
      className="copper-file-peek"
      style={{
        left: Math.min(row.right + 8, window.innerWidth - WIDTH - 8),
        // Rows low in the window put the preview above their lower edge.
        ...(row.top > window.innerHeight / 2
          ? { bottom: window.innerHeight - row.bottom }
          : { top: row.top }),
      }}
      // The row already has the name, and nothing here can be used.
      aria-hidden="true"
    >
      {kind === "image" ? (
        <Picture key={shown.path} vaultId={vaultId} path={shown.path} />
      ) : (
        <Contents key={shown.path} vaultId={vaultId} path={shown.path} />
      )}
    </div>,
    document.body,
  );
}

function Picture({ vaultId, path }: { vaultId: string; path: string }) {
  const { url } = useVaultImage(vaultId, path);
  return url ? <img src={url} alt="" /> : null;
}

function Contents({ vaultId, path }: { vaultId: string; path: string }) {
  const host = useRef<HTMLDivElement>(null);
  const client = useQueryClient();
  useEffect(() => {
    let live = true;
    let stop: (() => void) | undefined;
    void (async () => {
      if (kindOfName(path) === "markdown") {
        const { loadNotePreview } = await import(
          "@/features/editor/load-note-preview"
        );
        const preview = await loadNotePreview(vaultId, path);
        if (live)
          host.current?.replaceChildren(previewDom(preview, () => undefined));
        return;
      }
      const [{ FileEmbed }, { reactView }] = await Promise.all([
        import("@/features/embeds/file-embed"),
        import("@/features/embeds/react-view"),
      ]);
      if (!live) return;
      const view = reactView(
        client,
        <FileEmbed
          vaultId={vaultId}
          from=""
          name={path}
          part=""
          onOpen={() => undefined}
        />,
      );
      stop = view.destroy;
      host.current?.replaceChildren(view.dom);
    })().catch(() => {
      if (live) host.current?.replaceChildren(fileName(path));
    });
    return () => {
      live = false;
      stop?.();
    };
  }, [client, vaultId, path]);
  return <div ref={host} />;
}
