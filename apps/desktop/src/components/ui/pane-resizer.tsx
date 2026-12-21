interface PaneResizerProps {
  cssVar: string;
  min: number;
  max: number;
  invert?: boolean;
  lineBelowHeader?: boolean;
  /** Accessible name; when set, the divider is focusable and arrow keys resize it. */
  label?: string;
  /** Current width when the CSS variable is unset, e.g. a measured pane. */
  measure?: () => number | undefined;
  /** Upper bound that depends on the layout, e.g. the space left for other panes. */
  maxFor?: () => number;
}

const KEY_STEP = 16;

function readCssPx(name: string, fallback: number) {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name);
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : fallback;
}

export function PaneResizer({
  cssVar,
  min,
  max,
  invert = false,
  lineBelowHeader = false,
  label,
  measure,
  maxFor,
}: PaneResizerProps) {
  const current = () => readCssPx(cssVar, measure?.() ?? min);
  const limit = () => Math.max(min, Math.min(max, maxFor?.() ?? max));
  const set = (width: number) =>
    document.documentElement.style.setProperty(
      cssVar,
      `${Math.round(Math.min(limit(), Math.max(min, width)))}px`,
    );
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      className="copper-resizer"
      data-line-below-header={lineBelowHeader || undefined}
      aria-label={label}
      tabIndex={label ? 0 : undefined}
      aria-valuemin={label ? min : undefined}
      aria-valuemax={label ? limit() : undefined}
      aria-valuenow={label ? Math.round(current()) : undefined}
      onKeyDown={
        label
          ? (event) => {
              const direction =
                event.key === "ArrowLeft"
                  ? -1
                  : event.key === "ArrowRight"
                    ? 1
                    : 0;
              if (event.key === "Home") set(min);
              else if (event.key === "End") set(limit());
              else if (direction)
                set(current() + direction * (invert ? -KEY_STEP : KEY_STEP));
              else return;
              event.preventDefault();
              event.currentTarget.setAttribute(
                "aria-valuenow",
                String(Math.round(current())),
              );
            }
          : undefined
      }
      onPointerDown={(event) => {
        event.preventDefault();
        const pointerId = event.pointerId;
        const originX = event.clientX;
        const originWidth = current();
        const target = event.currentTarget;
        target.setPointerCapture(pointerId);

        const onMove = (moveEvent: PointerEvent) => {
          const next = Math.min(
            limit(),
            Math.max(
              min,
              originWidth +
                (invert
                  ? originX - moveEvent.clientX
                  : moveEvent.clientX - originX),
            ),
          );
          document.documentElement.style.setProperty(cssVar, `${next}px`);
        };
        const onUp = () => {
          target.releasePointerCapture(pointerId);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      }}
    />
  );
}
