/** Compares two versions of a rendered document, block by block. */

/** What a reader would see of a block, without ids and line numbers. */
export function blockKey(block: Element): string {
  const pictures = [...block.querySelectorAll("img")].map(
    (image) => image.dataset.local ?? image.getAttribute("src") ?? "",
  );
  return [
    block.tagName,
    block.textContent ?? "",
    ...pictures,
    ...[...block.querySelectorAll<HTMLInputElement>("input")].map((box) =>
      String(box.checked),
    ),
  ].join("\n");
}

export interface BlockChanges {
  /** New places of blocks that are new or different, in runs. */
  groups: number[][];
  /** Whether text was only added and every old block is still there. */
  added: boolean;
  /** New place of an old block, or -1 when it is gone. */
  moved: (old: number) => number;
}

export function compareBlocks(
  before: readonly string[],
  after: readonly string[],
): BlockChanges {
  let head = 0;
  while (
    head < before.length &&
    head < after.length &&
    before[head] === after[head]
  )
    head++;
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  // Blocks between the ends that only moved are not changes.
  const places = new Map<string, number[]>();
  for (let index = head; index < after.length - tail; index++)
    places.set(after[index], [...(places.get(after[index]) ?? []), index]);
  const target = new Map<number, number>();
  const kept = new Set<number>();
  for (let index = head; index < before.length - tail; index++) {
    const place = places.get(before[index])?.shift();
    if (place === undefined) continue;
    target.set(index, place);
    kept.add(place);
  }
  const groups: number[][] = [];
  for (let index = head; index < after.length - tail; index++) {
    if (kept.has(index)) continue;
    const group = groups.at(-1);
    if (group?.at(-1) === index - 1) group.push(index);
    else groups.push([index]);
  }
  const shift = after.length - before.length;
  return {
    groups,
    added: target.size === before.length - head - tail,
    moved: (old) =>
      old < head
        ? old
        : old >= before.length - tail
          ? old + shift
          : (target.get(old) ?? -1),
  };
}
