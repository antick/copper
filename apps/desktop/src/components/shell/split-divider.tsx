import type { RefObject } from "react";

const KEY_STEP_PX = 16;
/** Share step and minimum when the layout has no measured width (e.g. tests). */
const FALLBACK_STEP = 0.02;
const FALLBACK_MIN = 0.1;

/**
 * Resize the pane at `index` against the pane after it. Sizes are shares of
 * the editor width, so a saved layout fits any window width.
 */
export function resizePair(
  sizes: readonly number[],
  index: number,
  delta: number,
  min: number,
) {
  const a = sizes[index];
  const b = sizes[index + 1];
  if (a == null || b == null) return [...sizes];
  const floor = Math.min(min, (a + b) / 2);
  const nextA = Math.min(a + b - floor, Math.max(floor, a + delta));
  const next = [...sizes];
  next[index] = nextA;
  next[index + 1] = a + b - nextA;
  return next;
}

export function SplitDivider({
  index,
  sizes,
  containerRef,
  minPanePx,
  label = `Resize editor panes ${index + 1} and ${index + 2}`,
  onResize,
}: {
  /** The divider sits between pane `index` and pane `index + 1`. */
  index: number;
  sizes: readonly number[];
  containerRef: RefObject<HTMLElement | null>;
  minPanePx: number;
  label?: string;
  onResize: (sizes: number[]) => void;
}) {
  const width = () => containerRef.current?.getBoundingClientRect().width ?? 0;
  const minShare = () => {
    const total = width();
    return total > 0 ? minPanePx / total : FALLBACK_MIN;
  };
  const step = () => {
    const total = width();
    return total > 0 ? KEY_STEP_PX / total : FALLBACK_STEP;
  };
  const a = sizes[index] ?? 0;
  const b = sizes[index + 1] ?? 0;
  const percent = a + b > 0 ? Math.round((a / (a + b)) * 100) : 50;
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${percent}% left`}
      tabIndex={0}
      className="copper-resizer copper-split-divider"
      onKeyDown={(event) => {
        let delta = 0;
        if (event.key === "ArrowLeft") delta = -step();
        else if (event.key === "ArrowRight") delta = step();
        else if (event.key === "Home") delta = -Number.MAX_VALUE;
        else if (event.key === "End") delta = Number.MAX_VALUE;
        else return;
        event.preventDefault();
        onResize(resizePair(sizes, index, delta, minShare()));
      }}
      onPointerDown={(event) => {
        event.preventDefault();
        const pointerId = event.pointerId;
        const originX = event.clientX;
        const origin = [...sizes];
        const total = width();
        const target = event.currentTarget;
        target.setPointerCapture?.(pointerId);
        const onMove = (move: PointerEvent) => {
          if (total <= 0) return;
          onResize(
            resizePair(
              origin,
              index,
              (move.clientX - originX) / total,
              minPanePx / total,
            ),
          );
        };
        const onUp = () => {
          target.releasePointerCapture?.(pointerId);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      }}
    />
  );
}
