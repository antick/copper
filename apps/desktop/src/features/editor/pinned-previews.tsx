import { GripHorizontal, PanelRightOpen, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { IconButton } from "@/components/ui/icon-button";
import {
  type LinkPreview,
  PREVIEW_ACTION,
  type PreviewAction,
} from "./extensions/link-previews";
import { requestNoteHeading } from "./note-heading-requests";

function pinnedKey({ preview }: PreviewAction) {
  return JSON.stringify([preview.path, preview.heading]);
}

export function PinnedPreviews({
  vaultId,
  onOpenToSide,
}: {
  vaultId: string;
  onOpenToSide: (path: string) => void;
}) {
  const [pins, setPins] = useState<PreviewAction[]>([]);
  function side(preview: LinkPreview) {
    if (preview.heading)
      requestNoteHeading(vaultId, preview.path, preview.heading);
    onOpenToSide(preview.path);
  }
  useEffect(() => {
    function handle(event: Event) {
      const detail = (event as CustomEvent<PreviewAction>).detail;
      if (detail.preview.vaultId !== vaultId) return;
      if (detail.action === "side") return side(detail.preview);
      setPins((items) => [
        ...items.filter((item) => pinnedKey(item) !== pinnedKey(detail)),
        detail,
      ]);
    }
    window.addEventListener(PREVIEW_ACTION, handle);
    return () => window.removeEventListener(PREVIEW_ACTION, handle);
  });
  return createPortal(
    pins.map((pin) => (
      <PinnedPreview
        key={pinnedKey(pin)}
        pin={pin}
        side={() => side(pin.preview)}
        close={() => setPins((items) => items.filter((item) => item !== pin))}
      />
    )),
    document.body,
  );
}

function PinnedPreview({
  pin,
  side,
  close,
}: {
  pin: PreviewAction;
  side: () => void;
  close: () => void;
}) {
  const { preview } = pin;
  const card = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const place = useCallback((left: number, top: number) => {
    const node = card.current;
    if (!node) return;
    node.style.left = `${Math.max(0, Math.min(left, window.innerWidth - node.offsetWidth))}px`;
    node.style.top = `${Math.max(0, Math.min(top, window.innerHeight - node.offsetHeight))}px`;
  }, []);
  useLayoutEffect(() => {
    body.current?.replaceChildren(preview.body.cloneNode(true));
    place(pin.left, pin.top);
    function constrain() {
      if (card.current) place(card.current.offsetLeft, card.current.offsetTop);
    }
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(constrain);
    if (card.current) observer?.observe(card.current);
    window.addEventListener("resize", constrain);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", constrain);
    };
  }, [pin, preview, place]);
  return (
    <aside
      ref={card}
      className="copper-link-preview copper-pinned-preview"
      aria-label={`Pinned preview: ${preview.title}`}
    >
      <div className="copper-preview-actions">
        <IconButton
          label="Move preview"
          title="Drag or use arrow keys"
          className="copper-preview-move"
          onPointerDown={(event) => {
            if (!card.current || event.button !== 0) return;
            drag.current = {
              x: event.clientX - card.current.offsetLeft,
              y: event.clientY - card.current.offsetTop,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (drag.current)
              place(
                event.clientX - drag.current.x,
                event.clientY - drag.current.y,
              );
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onKeyDown={(event) => {
            const node = card.current;
            if (!node || !event.key.startsWith("Arrow")) return;
            event.preventDefault();
            place(
              node.offsetLeft +
                (event.key === "ArrowLeft"
                  ? -16
                  : event.key === "ArrowRight"
                    ? 16
                    : 0),
              node.offsetTop +
                (event.key === "ArrowUp"
                  ? -16
                  : event.key === "ArrowDown"
                    ? 16
                    : 0),
            );
          }}
        >
          <GripHorizontal size={16} />
        </IconButton>
        <IconButton
          label="Open to the side"
          title="Open to the side"
          onClick={side}
        >
          <PanelRightOpen size={16} />
        </IconButton>
        <IconButton label="Close preview" title="Close preview" onClick={close}>
          <X size={16} />
        </IconButton>
      </div>
      <div className="copper-link-preview-body">
        {preview.folder && (
          <div className="copper-link-preview-folder">{preview.folder}</div>
        )}
        <div className="copper-link-preview-title">{preview.title}</div>
        <div ref={body} />
      </div>
    </aside>
  );
}
