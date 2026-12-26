import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { IconButton } from "@/components/ui/icon-button";
import "./picture-stage.css";

const STEP = 1.25;
const LEAST = 0.05;
const MOST = 16;

const within = (scale: number) => Math.min(MOST, Math.max(LEAST, scale));

/** A picture that can be made larger, moved and left for the next one. */
export function PictureStage({
  url,
  label,
  onSize,
  onPrevious,
  onNext,
  onClose,
}: {
  url: string;
  label: string;
  onSize?: (width: number, height: number) => void;
  onPrevious?: () => void;
  onNext?: () => void;
  onClose?: () => void;
}) {
  /** Nothing means that the picture fits the space. */
  const [scale, setScale] = useState<number>();
  const [size, setSize] = useState<{ width: number; height: number }>();
  const stage = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number }>(
    undefined,
  );
  /** The part of the picture that stays in place during a zoom. */
  const hold = useRef<{ x: number; y: number; at: [number, number] }>(
    undefined,
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: Another picture starts at its own size.
  useEffect(() => {
    setScale(undefined);
    setSize(undefined);
  }, [url]);

  const current = () =>
    scale ??
    (picture.current && size
      ? picture.current.getBoundingClientRect().width / size.width
      : 1);

  function zoom(factor: number, at?: { x: number; y: number }) {
    const box = stage.current?.getBoundingClientRect();
    const image = picture.current?.getBoundingClientRect();
    if (box && image?.width) {
      const x = at?.x ?? box.left + box.width / 2;
      const y = at?.y ?? box.top + box.height / 2;
      hold.current = {
        x: (x - image.left) / image.width,
        y: (y - image.top) / image.height,
        at: [x, y],
      };
    }
    setScale(within(current() * factor));
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs after each zoom.
  useLayoutEffect(() => {
    const kept = hold.current;
    const image = picture.current?.getBoundingClientRect();
    hold.current = undefined;
    if (!kept || !image || !stage.current) return;
    stage.current.scrollLeft += image.left + kept.x * image.width - kept.at[0];
    stage.current.scrollTop += image.top + kept.y * image.height - kept.at[1];
  }, [scale]);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    const element = stage.current;
    // React can't cancel a wheel event, and the page would zoom instead.
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomRef.current(Math.exp(-event.deltaY / 240), {
        x: event.clientX,
        y: event.clientY,
      });
    };
    element?.addEventListener("wheel", wheel, { passive: false });
    return () => element?.removeEventListener("wheel", wheel);
  }, []);

  function onKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const actions: Record<string, (() => void) | undefined> = {
      "+": () => zoom(STEP),
      "=": () => zoom(STEP),
      "-": () => zoom(1 / STEP),
      "0": () => setScale(undefined),
      "1": () => setScale(1),
      ArrowLeft: scale === undefined ? onPrevious : undefined,
      ArrowRight: scale === undefined ? onNext : undefined,
      Escape: onClose,
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  }

  return (
    <div className="copper-picture" onKeyDown={onKeyDown}>
      <div
        ref={stage}
        className="copper-image-stage"
        data-zoomed={scale !== undefined || undefined}
        onPointerDown={(event) => {
          const box = event.currentTarget;
          if (event.button !== 0 || scale === undefined) return;
          box.setPointerCapture(event.pointerId);
          drag.current = {
            x: event.clientX,
            y: event.clientY,
            left: box.scrollLeft,
            top: box.scrollTop,
          };
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          const { x, y, left, top } = drag.current;
          event.currentTarget.scrollLeft = left - (event.clientX - x);
          event.currentTarget.scrollTop = top - (event.clientY - y);
        }}
        onPointerUp={() => {
          drag.current = undefined;
        }}
        onDoubleClick={(event) =>
          scale === undefined
            ? zoom(1 / current(), { x: event.clientX, y: event.clientY })
            : setScale(undefined)
        }
      >
        <img
          ref={picture}
          src={url}
          alt={label}
          draggable={false}
          style={
            scale !== undefined && size
              ? {
                  width: size.width * scale,
                  height: size.height * scale,
                  maxWidth: "none",
                  maxHeight: "none",
                }
              : undefined
          }
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
            // Some drawings carry no size of their own.
            const width = naturalWidth || 600;
            const height = naturalHeight || 400;
            setSize({ width, height });
            onSize?.(width, height);
          }}
        />
      </div>
      <div className="copper-picture-tools">
        {onPrevious || onNext ? (
          <>
            <IconButton
              label="Previous picture"
              disabled={!onPrevious}
              onClick={onPrevious}
            >
              <ChevronLeft size={16} />
            </IconButton>
            <IconButton
              label="Next picture"
              disabled={!onNext}
              onClick={onNext}
            >
              <ChevronRight size={16} />
            </IconButton>
          </>
        ) : null}
        <IconButton label="Zoom out" onClick={() => zoom(1 / STEP)}>
          <ZoomOut size={16} />
        </IconButton>
        <button
          type="button"
          className="copper-text-button"
          title="Show at full size"
          onClick={() => setScale(1)}
        >
          {scale === undefined ? "Fit" : `${Math.round(scale * 100)}%`}
        </button>
        <IconButton label="Zoom in" onClick={() => zoom(STEP)}>
          <ZoomIn size={16} />
        </IconButton>
        <IconButton label="Fit in window" onClick={() => setScale(undefined)}>
          <Maximize size={15} />
        </IconButton>
        {onClose ? (
          <IconButton label="Close image" autoFocus onClick={onClose}>
            <X size={16} />
          </IconButton>
        ) : null}
      </div>
    </div>
  );
}
