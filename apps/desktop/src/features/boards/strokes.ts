import { getStroke } from "perfect-freehand";
import type { Stroke } from "@/features/boards/json-canvas";

/** SVG path for a stroke's outline, smoothed with quadratic curves. */
export function strokePath(stroke: Pick<Stroke, "points" | "size">): string {
  const outline = getStroke(stroke.points, {
    size: stroke.size,
    thinning: 0.5,
    smoothing: 0.5,
    streamline: 0.5,
    // Mice report a constant pressure; simulate it from speed instead.
    simulatePressure: stroke.points.every(([, , pressure]) => pressure === 0.5),
  });
  if (outline.length < 2) return "";
  const [first, ...rest] = outline;
  if (!first) return "";
  let d = `M ${first[0].toFixed(2)} ${first[1].toFixed(2)} Q`;
  for (let index = 0; index < outline.length; index += 1) {
    const [x0, y0] = outline[index] ?? first;
    const [x1, y1] = outline[(index + 1) % outline.length] ?? first;
    d += ` ${x0.toFixed(2)} ${y0.toFixed(2)} ${((x0 + x1) / 2).toFixed(2)} ${((y0 + y1) / 2).toFixed(2)}`;
  }
  return rest.length ? `${d} Z` : "";
}

function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared),
        );
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Whether a board point is on a stroke, with some slack for the pointer. */
export function hitsStroke(
  stroke: Stroke,
  x: number,
  y: number,
  slack = 6,
): boolean {
  const reach = stroke.size / 2 + slack;
  const points = stroke.points;
  if (points.length === 1) {
    const [only] = points;
    return only ? Math.hypot(x - only[0], y - only[1]) <= reach : false;
  }
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    if (a && b && distanceToSegment(x, y, a[0], a[1], b[0], b[1]) <= reach) {
      return true;
    }
  }
  return false;
}
