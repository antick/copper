/** Places notes so that linked ones are near each other. */

const LINK_LENGTH = 62;
/** Notes farther apart than this do not push each other. */
const PUSH_RANGE = 150;
const PUSH = 900;
const COOLING = 0.978;
const REST = 0.012;

export interface Layout {
  x: Float64Array;
  y: Float64Array;
  /** Moves every note a little. False once they rest. */
  step: () => boolean;
}

export function createLayout(
  count: number,
  links: readonly (readonly [number, number])[],
  /** Places of notes that were on the map before. */
  start?: (index: number) => { x: number; y: number } | undefined,
): Layout {
  const x = new Float64Array(count);
  const y = new Float64Array(count);
  const vx = new Float64Array(count);
  const vy = new Float64Array(count);
  const degree = new Float64Array(count);
  for (const [a, b] of links) {
    degree[a]++;
    degree[b]++;
  }
  // Notes with many links start in the middle, and the others around them.
  const order = Array.from({ length: count }, (_, index) => index).sort(
    (a, b) => degree[b] - degree[a] || a - b,
  );
  let known = 0;
  order.forEach((index, place) => {
    const before = start?.(index);
    if (before) known++;
    const radius = 16 * Math.sqrt(place + 0.5);
    const angle = place * 2.399963;
    x[index] = before?.x ?? radius * Math.cos(angle);
    y[index] = before?.y ?? radius * Math.sin(angle);
  });
  // A map that only changed a little settles without a jump.
  let heat = count && known / count > 0.8 ? 0.15 : 1;

  function step() {
    if (heat < REST || !count) return false;
    const cells = new Map<number, number[]>();
    const cell = (value: number) => Math.floor(value / PUSH_RANGE) + 5_000;
    for (let i = 0; i < count; i++) {
      const key = cell(x[i]) * 10_007 + cell(y[i]);
      const found = cells.get(key);
      if (found) found.push(i);
      else cells.set(key, [i]);
    }
    for (let i = 0; i < count; i++) {
      const column = cell(x[i]);
      const row = cell(y[i]);
      for (let c = column - 1; c <= column + 1; c++)
        for (let r = row - 1; r <= row + 1; r++)
          for (const j of cells.get(c * 10_007 + r) ?? []) {
            if (j <= i) continue;
            let dx = x[i] - x[j];
            let dy = y[i] - y[j];
            if (!dx && !dy) {
              dx = ((i % 7) - 3) * 0.1 + 0.05;
              dy = ((j % 5) - 2) * 0.1 + 0.05;
            }
            const distance2 = Math.max(16, dx * dx + dy * dy);
            if (distance2 > PUSH_RANGE * PUSH_RANGE) continue;
            const push = ((PUSH / distance2) * heat) / Math.sqrt(distance2);
            vx[i] += dx * push;
            vy[i] += dy * push;
            vx[j] -= dx * push;
            vy[j] -= dy * push;
          }
    }
    for (const [a, b] of links) {
      const dx = x[b] - x[a];
      const dy = y[b] - y[a];
      const distance = Math.hypot(dx, dy) || 1;
      // Notes with many links are pulled less, or they would never rest.
      const pull =
        ((distance - LINK_LENGTH) / distance) *
        heat *
        (0.5 / Math.min(degree[a], degree[b]));
      const share = degree[b] / (degree[a] + degree[b]);
      vx[a] += dx * pull * share;
      vy[a] += dy * pull * share;
      vx[b] -= dx * pull * (1 - share);
      vy[b] -= dy * pull * (1 - share);
    }
    for (let i = 0; i < count; i++) {
      vx[i] = (vx[i] - x[i] * 0.012 * heat) * 0.62;
      vy[i] = (vy[i] - y[i] * 0.012 * heat) * 0.62;
      x[i] += vx[i];
      y[i] += vy[i];
    }
    heat *= COOLING;
    return heat >= REST;
  }
  return { x, y, step };
}
