export interface LineChange {
  kind: "same" | "del" | "add";
  text: string;
}

/** Tables of common lines grow with both sides, so large ones are avoided. */
const MAX_CELLS = 4_000_000;

/**
 * The lines that lead from one text to another, removed ones first. When both
 * differ too much to compare, the middle is one large change.
 */
export function lineChanges(before: string, after: string): LineChange[] {
  const old = before.split("\n");
  const next = after.split("\n");
  let head = 0;
  while (head < old.length && head < next.length && old[head] === next[head])
    head++;
  let tail = 0;
  while (
    tail < Math.min(old.length, next.length) - head &&
    old[old.length - 1 - tail] === next[next.length - 1 - tail]
  )
    tail++;
  const same = (text: string): LineChange => ({ kind: "same", text });
  return [
    ...old.slice(0, head).map(same),
    ...middle(
      old.slice(head, old.length - tail),
      next.slice(head, next.length - tail),
    ),
    ...old.slice(old.length - tail).map(same),
  ];
}

function middle(old: string[], next: string[]): LineChange[] {
  const del = (text: string): LineChange => ({ kind: "del", text });
  const add = (text: string): LineChange => ({ kind: "add", text });
  if (!old.length || !next.length || old.length * next.length > MAX_CELLS)
    return [...old.map(del), ...next.map(add)];
  const width = next.length + 1;
  const common = new Uint32Array((old.length + 1) * width);
  for (let a = old.length - 1; a >= 0; a--)
    for (let b = next.length - 1; b >= 0; b--)
      common[a * width + b] =
        old[a] === next[b]
          ? common[(a + 1) * width + b + 1] + 1
          : Math.max(common[(a + 1) * width + b], common[a * width + b + 1]);
  const changes: LineChange[] = [];
  let a = 0;
  let b = 0;
  while (a < old.length || b < next.length) {
    if (a < old.length && b < next.length && old[a] === next[b]) {
      changes.push({ kind: "same", text: old[a] });
      a++;
      b++;
    } else if (
      a < old.length &&
      (b === next.length ||
        common[(a + 1) * width + b] >= common[a * width + b + 1])
    )
      changes.push(del(old[a++]));
    else changes.push(add(next[b++]));
  }
  return changes;
}

/** Drops unchanged lines that are far from a change, and counts them. */
export function nearChanges(changes: readonly LineChange[], context = 3) {
  const near = new Uint8Array(changes.length);
  changes.forEach((change, at) => {
    if (change.kind === "same") return;
    near.fill(1, Math.max(0, at - context), at + context + 1);
  });
  const rows: (LineChange | { kind: "gap"; lines: number })[] = [];
  changes.forEach((change, at) => {
    if (near[at]) {
      rows.push(change);
      return;
    }
    const last = rows.at(-1);
    if (last?.kind === "gap") last.lines++;
    else rows.push({ kind: "gap", lines: 1 });
  });
  return rows;
}
