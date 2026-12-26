export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A line between cards that line up, in board coordinates. */
export interface Guide {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
}

const START = { x: "x", y: "y" } as const;
const SIZE = { x: "width", y: "height" } as const;

/** Start, middle and end of a box along one axis. */
const lines = (box: Box, axis: "x" | "y") => {
  const start = box[START[axis]];
  const size = box[SIZE[axis]];
  return [start, start + size / 2, start + size];
};

/**
 * Finds the cards that a moved box lines up with. `x` and `y` say how far it
 * still has to move to line up exactly.
 */
export function alignBox(
  box: Box,
  others: readonly Box[],
  within: number,
): { x: number; y: number; guides: Guide[] } {
  const move = { x: 0, y: 0 };
  for (const axis of ["x", "y"] as const) {
    let nearest = within;
    for (const other of others)
      for (const line of lines(other, axis))
        for (const own of lines(box, axis))
          if (Math.abs(line - own) < nearest) {
            nearest = Math.abs(line - own);
            move[axis] = line - own;
          }
  }
  const placed = { ...box, x: box.x + move.x, y: box.y + move.y };
  const guides = new Map<string, Guide>();
  for (const axis of ["x", "y"] as const) {
    const cross = axis === "x" ? "y" : "x";
    for (const other of others)
      for (const line of lines(other, axis)) {
        if (!lines(placed, axis).some((own) => Math.abs(own - line) < 0.5))
          continue;
        const ends = [...lines(placed, cross), ...lines(other, cross)];
        const key = `${axis}${Math.round(line)}`;
        const known = guides.get(key);
        guides.set(key, {
          axis,
          at: line,
          from: Math.min(...ends, known?.from ?? Infinity),
          to: Math.max(...ends, known?.to ?? -Infinity),
        });
      }
  }
  return { ...move, guides: [...guides.values()] };
}
